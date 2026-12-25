import type { DB } from '@op-engineering/op-sqlite';
import {
  createMessage,
  listMessages,
  setStatus,
  updateContent,
} from '../../../db/repos/aiMessages';
import {
  createSession,
  findEmpty,
  findLatestByStage,
  getSession,
  hasMessages,
  setSetup,
  setSnapshot,
  setTitle,
  setUnread,
  touch,
} from '../../../db/repos/aiSessions';
import { getPreset } from '../../../db/repos/presets';
import { getCapabilityOverride } from '../../../db/repos/capabilityOverrides';
import type { AiMessageStatus, AiSessionRow, PresetRow } from '../../../db/types';
import { getDb } from '../../../db/db';
import { applyCapabilityOverride, getCapability, type Capability } from '../../prompts/capabilities';
import { CAPABILITY } from '../../../lib/keys';
import { getStageInstruction } from '../../prompts/stages';
import {
  parseContentRefs,
  renderAdoptedIndex,
  resolveAdoptedIndex,
  resolveContentRefs,
  type ContentRef,
} from '../../../lib/contentRefs';
import {
  parseSessionConfig,
  serializeSessionConfig,
  type SessionConfig,
} from './sessionConfig';
import { parseSceneModel, type SceneModelJson } from '../../core/providers/sceneModel';
import {
  chatOnce,
  isConnectionError,
  streamChat,
  type ChatMessage,
} from '../../core/transport/sse';
import { renderRelated } from '../../context/related/renderer';
import { assembleAgentSystem } from '../../prompts/assembler';
import { resolveProvider } from '../../core/providers/resolveProvider';
import { parseTurnContext } from '../../context/turn/turnContext';
import { makeTitle } from './sessionUtils';
import { runAgent, stripToolCallMarkup, type AgentTrace } from '../runtime/agentRuntime';
import { restoreTaskState, TASK_STATE_TOOL, TASK_RULES, type TaskState } from '../task/taskState';
import { applyQuestionAnswer, recordQuestion, COLLABORATION_RULES } from '../task/collaboration';
import { RETRIEVAL_POLICY } from '../../retrieval/retrievalPolicy';
import type { AgentResult } from '../result/agentResult';
import { getAgentTools } from '../tools';
import { buildWorkspaceSystem } from '../../context/workspace/workspaceContext';
import { getThinking } from '../../state/thinkingStore';
import { appendTrace } from '../../../db/repos/aiTraces';
import { queryOne } from '../../../db/sql';
import * as wireLog from '../../core/observability/wireLog';
import { contextBudget, estimateMessages } from '../../context/budget/contextBudget';
import { compactHistory, restoreHistorySummary, taskStateFromMetadata, type HistoryEntry } from '../../context/turn/historyMemory';
import { loadBookMemory, saveBookMemory } from '../../context/turn/bookMemory';

export type LiveStep = {
  kind: 'tool';
  /** Human label, e.g. `检索「主角」`. */
  label: string;
};

/** What the reply is heading toward, used to pick the right skeleton. */
export type LivePendingKind = 'text' | 'cards' | 'question' | null;

/**
 * Everything the UI needs to render a reply *while it streams*: the retrieval
 * steps taken so far, live reasoning, the answer text accumulating so far, and
 * what kind of payload is expected (to show the matching skeleton).
 */
export type LiveStreamState = {
  phase: string | null;
  reasoning: string;
  text: string;
  steps: LiveStep[];
  pendingKind: LivePendingKind;
};

export type ConversationDelta = {
  messageId: string;
  content: string;
  status: AiMessageStatus;
  /** Present while streaming; carry the live process/text/skeleton state. */
  live?: LiveStreamState;
};

type Runtime = {
  sessionId: string;
  streaming: boolean;
  abort: (() => void) | null;
  draftMessageId: string | null;
  buffer: string;
  lastFlushed: string;
  flushTimer: ReturnType<typeof setInterval> | null;
  turnCount: number;
  /** Final structured result of this turn (agent path); null while streaming. */
  result: AgentResult | null;
  /** Live process/text state pushed to the UI on every flush. */
  live: LiveStreamState;
  /** Signature of the last live snapshot pushed, to skip redundant notifies. */
  lastLiveSig: string;
};

type Listener = (delta: ConversationDelta) => void;

const runtimes = new Map<string, Runtime>();
const listeners = new Map<string, Set<Listener>>();
/** Sessions with a send that has not yet installed its runtime (pre-await race guard). */
const pendingSessions = new Set<string>();
let activeSessionId: string | null = null;

function notify(sessionId: string, delta: ConversationDelta): void {
  const set = listeners.get(sessionId);
  if (!set) {
    return;
  }
  for (const listener of set) {
    try {
      listener(delta);
    } catch (error) {
      console.log('[Moxia] AI listener failed', error);
    }
  }
}

function mergeModelOverride(
  base: SceneModelJson | undefined,
  over: SceneModelJson | undefined,
): SceneModelJson | undefined {
  if (!base && !over) {
    return undefined;
  }
  return { ...(base ?? {}), ...(over ?? {}) };
}

/** Fresh live state; every turn streams text + steps. */
function initialLive(): LiveStreamState {
  return {
    phase: null,
    reasoning: '',
    text: '',
    steps: [],
    pendingKind: 'text',
  };
}

/** Immutable snapshot (steps is the only mutable field) for the UI. */
function snapshotLive(live: LiveStreamState): LiveStreamState {
  return { ...live, steps: live.steps.slice() };
}

/** Cheap change signature so flush can skip redundant notifies. */
function liveSignature(live: LiveStreamState): string {
  return [
    live.phase ?? '',
    live.reasoning.length,
    live.text.length,
    live.steps.length,
    live.pendingKind ?? '',
  ].join('|');
}

/**
 * Prefix-match a streamed function-name fragment to a terminal tool. Name
 * fragments arrive incrementally (`e` → `emit_cards`), so match by prefix.
 */
function detectTerminal(fragment: string): 'cards' | 'question' | null {
  const name = fragment.toLowerCase();
  if (!name) {
    return null;
  }
  if ('emit_cards'.startsWith(name) || name.startsWith('emit_cards')) {
    return 'cards';
  }
  if ('ask_question'.startsWith(name) || name.startsWith('ask_question')) {
    return 'question';
  }
  return null;
}

/** Gateways that emit tool calls as text leak `<tool_call>` markup — hide it. */
function looksLikeToolMarkup(text: string): boolean {
  return /<tool_call|<function\s*=/i.test(text);
}

/** Bump when system prompt/workspace rules change so old snapshots rebuild. */
const PROMPT_VERSION = '4';

function buildSnapshotTag(
  bookId: string | null,
  stageKey: string | null,
  allowedToolNames: string[],
): string {
  return `<!-- prompt:v${PROMPT_VERSION} book:${bookId ?? '-'} stage:${
    stageKey ?? '-'
  } tools:${allowedToolNames.join(',')} -->`;
}

type SessionSetup = {
  capabilityKey: string;
  stageKey: string | null;
  presetId: string | null;
  configJson: string;
};

type BuildSetupInput = {
  capabilityKey?: string;
  stageKey?: string | null;
  preset?: PresetRow | null;
};

/** Build the initial capability/stage/config for a session. */
async function buildSetup(_db: DB, input: BuildSetupInput): Promise<SessionSetup> {
  if (input.preset) {
    const preset = input.preset;
    const config: SessionConfig = {
      attachments: parseContentRefs(preset.attachments_json),
      instruction: preset.instruction,
    };
    const model = parseSceneModel(preset.model_json);
    if (Object.keys(model).length > 0) {
      config.model = model;
    }
    return {
      capabilityKey: preset.capability_key,
      stageKey: null,
      presetId: preset.id,
      configJson: serializeSessionConfig(config),
    };
  }

  // Stage session: plain chat behaviour + the stage's instruction.
  const stageKey = input.stageKey ?? null;
  if (stageKey) {
    const config: SessionConfig = {
      attachments: [],
      instruction: getStageInstruction(stageKey),
    };
    return {
      capabilityKey: CAPABILITY.chat,
      stageKey,
      presetId: null,
      configJson: serializeSessionConfig(config),
    };
  }

  // Default chat (or another built-in capability).
  const capability = getCapability(input.capabilityKey ?? CAPABILITY.chat) ?? getCapability('chat');
  if (!capability) {
    throw new Error('未知能力');
  }
  const config: SessionConfig = {
    attachments: [],
    instruction: '',
  };
  if (capability.model) {
    config.model = capability.model;
  }
  return {
    capabilityKey: capability.key,
    stageKey: null,
    presetId: null,
    configJson: serializeSessionConfig(config),
  };
}

export type OpenSessionOptions = {
  capabilityKey?: string;
  /** Open/reuse a 导向 stage session with this tag. */
  stageKey?: string;
  presetId?: string | null;
  /** Always create a fresh regular chat instead of reusing an empty one. */
  forceNew?: boolean;
};

/**
 * Open a session bound to a capability/preset/stage, reusing an empty regular
 * chat when possible. Stage sessions reuse their `stage_key`'s latest
 * conversation instead.
 */
export async function openSession(
  bookId: string | null,
  options: OpenSessionOptions = {},
): Promise<AiSessionRow> {
  const db = await getDb();
  const desiredPresetId = options.presetId ?? null;
  const preset = desiredPresetId ? await getPreset(db, desiredPresetId) : null;
  const setup = await buildSetup(db, {
    capabilityKey: preset ? preset.capability_key : options.capabilityKey,
    stageKey: preset ? null : options.stageKey,
    preset,
  });

  // Stage sessions are singletons per (book, stage_key), unless the caller
  // explicitly asks for a fresh one (older ones stay in history).
  if (setup.stageKey) {
    if (!options.forceNew) {
      const existing = await findLatestByStage(db, bookId, setup.stageKey);
      if (existing) {
        return existing;
      }
    }
    return createSession(db, sessionInput(bookId, setup));
  }

  const empty = options.forceNew ? null : await findEmpty(db, bookId);
  if (empty && !(await hasMessages(db, empty.id))) {
    const same =
      empty.capability_key === setup.capabilityKey &&
      (empty.preset_id ?? null) === setup.presetId;
    if (same) {
      return empty;
    }
    await setSetup(db, empty.id, setup);
    return {
      ...empty,
      capability_key: setup.capabilityKey,
      stage_key: setup.stageKey,
      preset_id: setup.presetId,
      config_json: setup.configJson,
    };
  }

  return createSession(db, sessionInput(bookId, setup));
}

function sessionInput(bookId: string | null, setup: SessionSetup) {
  return {
    bookId,
    capabilityKey: setup.capabilityKey,
    stageKey: setup.stageKey,
    presetId: setup.presetId,
    configJson: setup.configJson,
  };
}

/**
 * Open a 导向 stage's session: reuse the stage's most recent conversation in the
 * book, or create a fresh one when none exists (or `forceNew` is set).
 */
export async function openStageSession(
  db: DB,
  bookId: string,
  stageKey: string,
  options: { forceNew?: boolean } = {},
): Promise<AiSessionRow> {
  if (!options.forceNew) {
    const existing = await findLatestByStage(db, bookId, stageKey);
    if (existing) {
      return existing;
    }
  }
  const setup = await buildSetup(db, { stageKey });
  return createSession(db, sessionInput(bookId, setup));
}

/**
 * Apply a capability/preset binding to an existing (empty) session and rebuild
 * its config. Used by the AI Tab preset switcher.
 */
export async function setSessionPreset(
  db: DB,
  session: AiSessionRow,
  options: OpenSessionOptions,
): Promise<AiSessionRow> {
  const preset = options.presetId ? await getPreset(db, options.presetId) : null;
  const setup = await buildSetup(db, {
    capabilityKey: preset ? preset.capability_key : options.capabilityKey,
    stageKey: preset ? null : options.stageKey,
    preset,
  });
  await setSetup(db, session.id, setup);
  return {
    ...session,
    capability_key: setup.capabilityKey,
    stage_key: setup.stageKey,
    preset_id: setup.presetId,
    config_json: setup.configJson,
  };
}

/**
 * Append a user message and stream the assistant reply.
 *
 * The system prompt (capability prompt + protocol) is assembled once on the
 * first turn and frozen; later turns reuse that snapshot. Associations are no
 * longer part of the system — the caller passes this turn's `@` tags, which are
 * resolved and frozen into the user message so the model sees them in history.
 *
 * `refs` omitted = legacy behaviour: the session's initial associations are
 * tagged on the first turn only (BookIdea flow).
 */
export async function send(
  session: AiSessionRow,
  input: string,
  refs?: ContentRef[],
): Promise<void> {
  const text = input.trim();
  if (!text) {
    return;
  }
  if (runtimes.get(session.id)?.streaming || pendingSessions.has(session.id)) {
    return;
  }
  pendingSessions.add(session.id);
  try {
    await sendLocked(session, text, refs);
  } finally {
    pendingSessions.delete(session.id);
  }
}

async function sendLocked(
  session: AiSessionRow,
  text: string,
  refs?: ContentRef[],
): Promise<void> {
  const db = await getDb();
  const current = (await getSession(db, session.id)) ?? session;
  const capability: Capability =
    applyCapabilityOverride(
      getCapability(current.capability_key) ?? (getCapability('chat') as Capability),
      await getCapabilityOverride(db, current.capability_key),
    );
  const config = parseSessionConfig(current.config_json);
  const modelOverride = mergeModelOverride(capability.model, config.model);
  const resolved = await resolveProvider(db, {
    sceneModel: modelOverride,
    session: current,
    thinking: getThinking(),
  });
  const { model, supportsTools } = resolved;
  const limitsForRequest = contextBudget(resolved.requestConfig.model, resolved.requestConfig.max_tokens, 120_000);
  const requestConfig = { ...resolved.requestConfig, max_tokens: limitsForRequest.output };

  const allowedTools = supportsTools
    ? getAgentTools({ bookId: current.book_id, stageKey: current.stage_key })
    : [];
  const allowedToolNames = allowedTools.map(item => item.function.name);
  // The snapshot is frozen across turns, but must be rebuilt when the prompt
  // version or the permission context (book binding / tool set) changes.
  const snapshotTag = buildSnapshotTag(current.book_id, current.stage_key, allowedToolNames);

  // Freeze on the first turn: assemble once, then reuse the snapshot verbatim.
  let system: string | null;
  const cachedSnapshot = current.system_snapshot;
  if (current.turn_count > 0 && cachedSnapshot && cachedSnapshot.startsWith(snapshotTag)) {
    system = cachedSnapshot.slice(snapshotTag.length).replace(/^\n/, '') || null;
  } else {
    const bookRow = current.book_id
      ? await queryOne<{ title: string }>(db, 'SELECT title FROM books WHERE id = ?', [
          current.book_id,
        ])
      : null;
    const workspace = await buildWorkspaceSystem(db, {
      bookId: current.book_id,
      bookTitle: bookRow?.title ?? null,
      stageKey: current.stage_key,
      toolsEnabled: supportsTools,
      allowedTools: allowedToolNames,
    });
    // Central assembly keeps workspace rules above task-specific instructions.
    // Card schemas and terminal output contracts remain owned by tool definitions.
    system = assembleAgentSystem({
      workspace,
      capabilityPrompt: capability.prompt,
      sessionInstruction: config.instruction,
      instructionLabel: current.preset_id
        ? '预设指令'
        : current.stage_key
          ? '阶段指令'
          : '会话指令',
    });
    await setSnapshot(db, current.id, `${snapshotTag}\n${system}`);
  }
  if (current.turn_count === 0) {
    await setTitle(db, current.id, makeTitle(text));
  }

  // This turn's tags: explicit `@` refs only (or, for legacy callers on the
  // first turn, the session's initial associations). Adopted cards are NOT
  // re-attached as bodies — instead a compact {category,title,id} index of the
  // session's adopted cards is appended to this turn's user message (see
  // below), so the model can target them by id while its bodies stay out of
  // history and are read on demand via tools.
  const turnRefs = refs ?? (current.turn_count === 0 ? config.attachments : []);
  const turnBlocks = turnRefs.length
    ? await resolveContentRefs(db, current.book_id, turnRefs, {})
    : [];
  const turnRender = renderRelated(turnBlocks) ?? '';

  const baseMeta = {
    type: 'text' as const,
    capabilityKey: current.capability_key,
  };

  const contextJson = JSON.stringify({
    model,
    systemChars: system?.length ?? 0,
    capabilityKey: current.capability_key,
    presetId: current.preset_id,
    turnRefs,
    turnRender,
  });
  const userMessage = await createMessage(db, {
    sessionId: current.id,
    role: 'user',
    content: text,
    status: 'done',
    contextJson,
  });
  const assistant = await createMessage(db, {
    sessionId: current.id,
    role: 'assistant',
    content: '',
    status: 'streaming',
    metaJson: JSON.stringify(baseMeta),
  });

  const history = await listMessages(db, current.id);
  let taskState: TaskState | null = restoreTaskState(history);
  const previousAssistant = history[history.length - 3];
  if (previousAssistant?.role === 'assistant' && previousAssistant.status === 'done') {
    try {
      taskState = applyQuestionAnswer(taskState, JSON.parse(previousAssistant.meta_json).question, text);
    } catch { /* Older messages may contain invalid metadata. */ }
  }
  let historyMessages: ChatMessage[] = [];
  const historyEntries: HistoryEntry[] = [];
  for (const message of history) {
    if (message.id === assistant.id) {
      continue;
    }
    // `content` holds text only; cards/question turns have empty content and are
    // not replayed (there is no JSON to imitate anymore). User text is always kept.
    const snapshot = message.role === 'assistant' && message.status === 'done'
      ? taskStateFromMetadata(message.meta_json) : null;
    if (message.role === 'system' || !message.content) {
      if (snapshot && historyEntries.length) historyEntries[historyEntries.length - 1].taskState = snapshot;
      continue;
    }
    // Re-attach a turn's frozen `@` associations to its user message so later
    // turns still see them via history (the UI bubble only shows the text).
    let content = message.content;
    if (message.role === 'user') {
      const turn = parseTurnContext(message.context_json);
      if (turn.render) {
        content = `${content}\n\n${turn.render}`;
      }
      if (turn.hint) {
        content = `${content}\n\n${turn.hint}`;
      }
    }
    const entry: HistoryEntry = { id: message.id, original: message.content, message: { role: message.role, content }, taskState: snapshot };
    historyEntries.push(entry);
    historyMessages.push(entry.message);
  }

  // Attach a compact index of the session's adopted cards to THIS turn's user
  // message (the last user entry). Pointers only — bodies stay out of history
  // and are read on demand via tools.
  const adoptedIndex = await resolveAdoptedIndex(db, current.book_id, config.adoptedRefs ?? []);
  const adoptedIndexText = renderAdoptedIndex(adoptedIndex);
  if (adoptedIndexText) {
    for (let i = historyMessages.length - 1; i >= 0; i -= 1) {
      const entry = historyMessages[i];
      if (entry.role === 'user') {
        historyMessages[i] = {
          ...entry,
          content: `${entry.content ?? ''}\n\n${adoptedIndexText}`,
        };
        break;
      }
    }
  }

  // Keep the index attached to the current turn when history is compacted.
  if (historyEntries.length && historyMessages.length === historyEntries.length) {
    historyEntries[historyEntries.length - 1].message = historyMessages[historyMessages.length - 1];
  }
  const bookMemory = await loadBookMemory(db, current.book_id).catch(() => '');
  const liveSystem = [system, bookMemory, supportsTools ? TASK_RULES : '',
    supportsTools ? COLLABORATION_RULES : '', supportsTools ? RETRIEVAL_POLICY : '',
    taskState ? '## 当前任务状态\n' + JSON.stringify(taskState) : ''].filter(Boolean).join('\n\n');
  const limits = contextBudget(requestConfig.model, requestConfig.max_tokens, 120_000);
  const reserved = estimateMessages([{ role: 'system', content: liveSystem }],
    supportsTools ? [...allowedTools, TASK_STATE_TOOL] : []) + 1024;
  const compacted = compactHistory(historyEntries, Math.max(0, limits.input - reserved), restoreHistorySummary(history));
  historyMessages = compacted.messages;

  const runtime: Runtime = {
    sessionId: current.id,
    streaming: true,
    abort: null,
    draftMessageId: assistant.id,
    buffer: '',
    lastFlushed: '',
    flushTimer: null,
    turnCount: current.turn_count,
    result: null,
    live: initialLive(),
    lastLiveSig: '',
  };
  runtimes.set(current.id, runtime);
  notify(current.id, {
    messageId: assistant.id,
    content: '',
    status: 'streaming',
    live: snapshotLive(runtime.live),
  });

  /** Accumulated reasoning text across agent steps (persisted in meta + traces). */
  let reasoningBuf = '';
  let traceStep = 0;
  /** Serializes trace writes so finalize can wait for them. */
  let traceChain: Promise<void> = Promise.resolve();
  /** Serializes streaming content writes so they can't overlap or land late. */
  let persistChain: Promise<void> = Promise.resolve();
  let lastPersistAt = 0;
  /**
   * Streaming only needs to reach the UI; persisting the whole growing buffer to
   * SQLite every 120ms is O(L²) I/O. Throttle intermediate writes and let
   * `finalize` persist the final content.
   */
  const STREAM_PERSIST_INTERVAL_MS = 1000;

  const persistContent = (content: string) => {
    runtime.lastFlushed = content;
    persistChain = persistChain
      .then(() => updateContent(db, assistant.id, content))
      .catch(error => console.log('[Moxia] flush AI message failed', error));
  };

  const flush = (status: AiMessageStatus) => {
    const streaming = status === 'streaming';
    const liveSig = streaming ? liveSignature(runtime.live) : '';
    const contentChanged = runtime.buffer !== runtime.lastFlushed;
    if (streaming && !contentChanged && liveSig === runtime.lastLiveSig) {
      return;
    }
    runtime.lastLiveSig = liveSig;
    if (contentChanged) {
      const now = Date.now();
      if (!streaming || now - lastPersistAt >= STREAM_PERSIST_INTERVAL_MS) {
        lastPersistAt = now;
        persistContent(runtime.buffer);
      }
    }
    notify(current.id, {
      messageId: assistant.id,
      content: runtime.buffer,
      status,
      ...(streaming ? { live: snapshotLive(runtime.live) } : {}),
    });
  };

  runtime.flushTimer = setInterval(() => {
    try {
      flush('streaming');
    } catch (error) {
      console.log('[Moxia] AI flush failed', error);
    }
  }, 120);

  const finalize = async (status: AiMessageStatus, errorMessage?: string) => {
    if (!runtime.streaming) {
      return;
    }
    runtime.streaming = false;
    wireLog.endTurn(current.id);
    if (runtime.flushTimer) {
      clearInterval(runtime.flushTimer);
      runtime.flushTimer = null;
    }
    runtime.abort = null;
    runtimes.delete(current.id);
    try {
      const result = runtime.result;
      if (status === 'done' && result?.kind === 'question') {
        taskState = recordQuestion(taskState, result.question, text);
      }
      const type = result?.kind ?? 'text';
      const meta: Record<string, unknown> = {
        ...baseMeta,
        ...(status === 'done' && compacted.summary ? { historySummary: compacted.summary } : {}),
        ...(status === 'done' && taskState ? { taskState } : {}),
        type,
        ...(reasoningBuf ? { reasoning: reasoningBuf } : {}),
        ...(errorMessage ? { error: errorMessage } : {}),
      };
      if (result?.kind === 'cards') {
        meta.items = result.items;
      } else if (result?.kind === 'question') {
        meta.question = result.question;
      }
      if (result && result.kind !== 'text' && result.preamble) {
        meta.preamble = result.preamble;
      }
      // `content` stores TEXT only; structured results live in `meta_json`.
      // A null result (plain no-tools streaming) is treated as text from buffer.
      const content = result ? (result.kind === 'text' ? result.text : '') : runtime.buffer;
      runtime.buffer = content;
      await persistChain;
      await updateContent(db, assistant.id, content);
      await setStatus(db, assistant.id, status, JSON.stringify(meta));
      if (status === 'done') {
        await saveBookMemory(db, current.book_id, userMessage.id,
          text, taskState).catch(error => console.log('[Moxia] save book memory failed', error));
      }
      await touch(db, current.id, runtime.turnCount + 1);
    } catch (error) {
      console.log('[Moxia] finalize AI message failed', error);
    }
    notify(current.id, { messageId: assistant.id, content: runtime.buffer, status });
    if (activeSessionId !== current.id) {
      try {
        await setUnread(db, current.id, 1);
      } catch (error) {
        console.log('[Moxia] set session unread failed', error);
      }
    }
  };

  const runFinalize = (status: AiMessageStatus, errorMessage?: string) => {
    finalize(status, errorMessage).catch(error =>
      console.log('[Moxia] finalize AI message failed', error),
    );
  };

  const persistTrace = (trace: AgentTrace) => {
    if (trace.kind === 'reasoning') {
      reasoningBuf = reasoningBuf ? `${reasoningBuf}\n\n${trace.text}` : trace.text;
      traceChain = traceChain
        .then(() =>
          appendTrace(db, {
            sessionId: current.id,
            messageId: assistant.id,
            stepIndex: traceStep++,
            kind: 'reasoning',
            resultDigest: trace.text.slice(0, 8000),
          }),
        )
        .catch(error => console.log('[Moxia] persist reasoning trace failed', error));
      return;
    }
    traceChain = traceChain
      .then(() =>
        appendTrace(db, {
          sessionId: current.id,
          messageId: assistant.id,
          stepIndex: traceStep++,
          kind: 'tool',
          tool: trace.name,
          argsJson: trace.args,
          resultDigest: trace.result.slice(0, 4000),
        }),
      )
      .catch(error => console.log('[Moxia] persist tool trace failed', error));
  };

  if (supportsTools) {
    // Agent turn: the model autonomously searches / reads, then answers. Tool
    // results live only in the runtime's working set and are persisted to
    // `ai_traces` for display; they are never fed back as chat history.
    //
    // Live UI rules: transition text between retrieval steps is hidden (the
    // steps + final answer are what the user sees); a step's text survives only
    // when the step turns out to be the final answer (no tool call followed).
    wireLog.beginTurn(current.id);
    const abortRun = runAgent({
      config: requestConfig,
      tools: [...allowedTools, TASK_STATE_TOOL],
      // Task state is already included once in liveSystem above. Do not append
      // a second copy: duplicated snapshots waste tokens and can appear to
      // contradict one another after state updates.
      system: liveSystem,
      taskUserText: text,
      taskState,
      onTaskState: state => { taskState = state; },
      history: historyMessages,
      toolContext: { db, bookId: current.book_id, stageKey: current.stage_key },
      wire: { sessionId: current.id },
      onStepStart: () => {
        runtime.live.text = '';
        runtime.live.phase = null;
        runtime.buffer = '';
      },
      onTextDelta: delta => {
        // Card / question sessions expect a structured payload, not prose.
        if (runtime.live.pendingKind !== 'text') {
          return;
        }
        // Only inspect the newly appended tail (plus a small overlap window) so
        // markup leaking across chunk boundaries is still caught without
        // re-scanning the whole growing reply on every delta.
        const overlap = runtime.live.text.slice(-48);
        const nextText = runtime.live.text + delta;
        if (looksLikeToolMarkup(overlap + delta) || looksLikeToolMarkup(nextText)) {
          // Keep any prose that preceded the leaked markup instead of dropping it.
          runtime.live.text = stripToolCallMarkup(nextText);
        } else {
          runtime.live.text = nextText;
        }
        // Keep the persisted buffer in sync so an error/timeout mid-stream still
        // finalizes with whatever text had already streamed out.
        runtime.buffer = runtime.live.text;
      },
      onReasoningDelta: delta => {
        runtime.live.reasoning += delta;
      },
      onToolCallName: fragment => {
        const pending = detectTerminal(fragment);
        if (pending) {
          // Terminal tool: keep the streamed explanation visible; it becomes
          // the message's display-only preamble and collapses once finalized.
          runtime.live.pendingKind = pending;
          return;
        }
        // Any other tool call means this step isn't the final answer — drop its prose.
        runtime.live.text = '';
        runtime.buffer = '';
      },
      onPhase: label => {
        if (label) {
          runtime.live.phase = label;
          runtime.live.text = '';
          runtime.buffer = '';
          runtime.live.steps.push({ kind: 'tool', label });
        } else {
          runtime.live.phase = null;
        }
      },
      onTrace: persistTrace,
      onFinal: async result => {
        runtime.result = result;
        await traceChain;
        runFinalize('done');
      },
      onError: async error => {
        const detail = error instanceof Error ? error.message : String(error);
        await traceChain;
        runFinalize('error', detail);
      },
    });
    runtime.abort = () => {
      abortRun();
      runFinalize('aborted');
    };
    return;
  }

  // No tools (e.g. a custom provider): plain single streaming request.
  wireLog.beginTurn(current.id);
  const plainMessages: ChatMessage[] = [];
  if (liveSystem) {
    plainMessages.push({ role: 'system', content: liveSystem });
  }
  plainMessages.push(...historyMessages);
  if (estimateMessages(plainMessages) > limits.input) {
    runFinalize('error', '当前请求超出上下文预算，请缩短输入或开启新会话。');
    return;
  }

  const startFallback = () => {
    chatOnce(requestConfig, plainMessages, { wire: { sessionId: current.id } })
      .then(result => {
        if (!runtime.streaming) {
          return;
        }
        runtime.buffer = result.content;
        runtime.live.text = result.content;
        notify(current.id, {
          messageId: assistant.id,
          content: runtime.buffer,
          status: 'streaming',
          live: snapshotLive(runtime.live),
        });
        runFinalize('done');
      })
      .catch(error => {
        const detail = error instanceof Error ? error.message : String(error);
        runFinalize('error', detail);
      });
  };

  let sseAbort: () => void;
  try {
    sseAbort = streamChat({
      config: requestConfig,
      messages: plainMessages,
      wire: { sessionId: current.id },
      onDelta: delta => {
        runtime.buffer += delta;
        runtime.live.text = runtime.buffer;
      },
      onReasoning: delta => {
        reasoningBuf += delta;
        runtime.live.reasoning += delta;
      },
      onDone: () => {
        runFinalize('done');
      },
      onError: error => {
        if (!runtime.streaming) {
          return;
        }
        if (isConnectionError(error) && runtime.buffer.length === 0) {
          startFallback();
          return;
        }
        const detail = error instanceof Error ? error.message : String(error);
        runFinalize('error', detail);
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    await finalize('error', detail);
    throw error;
  }

  runtime.abort = () => {
    sseAbort();
    runFinalize('aborted');
  };
}

export function abort(sessionId: string): void {
  runtimes.get(sessionId)?.abort?.();
}

/** Subscribe to streamed deltas; returns an unsubscribe function. */
export function subscribe(sessionId: string, listener: Listener): () => void {
  let set = listeners.get(sessionId);
  if (!set) {
    set = new Set<Listener>();
    listeners.set(sessionId, set);
  }
  set.add(listener);

  const runtime = runtimes.get(sessionId);
  if (runtime && runtime.draftMessageId) {
    listener({
      messageId: runtime.draftMessageId,
      content: runtime.buffer,
      status: 'streaming',
      live: snapshotLive(runtime.live),
    });
  }

  return () => {
    const current = listeners.get(sessionId);
    if (!current) {
      return;
    }
    current.delete(listener);
    if (current.size === 0) {
      listeners.delete(sessionId);
    }
  };
}

export function setActiveSession(sessionId: string | null): void {
  activeSessionId = sessionId;
}

export { makeTitle };
