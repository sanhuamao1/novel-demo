import type { DB } from '@op-engineering/op-sqlite';
import { listConfigs } from '../db/repos/aiConfigs';
import {
  createMessage,
  listMessages,
  setStatus,
  updateContent,
} from '../db/repos/aiMessages';
import {
  createSession,
  findEmpty,
  findLatestByCapability,
  getSession,
  hasMessages,
  setSetup,
  setSnapshot,
  setTitle,
  setUnread,
  touch,
} from '../db/repos/aiSessions';
import { getPreset } from '../db/repos/presets';
import { getCategory } from '../db/repos/categories';
import { getDocumentItem } from '../db/repos/items';
import { getCapabilityOverride } from '../db/repos/capabilityOverrides';
import { getLastUsedModel } from '../db/repos/settings';
import type { AiConfigRow, AiMessageStatus, AiSessionRow, PresetRow } from '../db/types';
import { getDb } from '../db/db';
import {
  parseExtra,
  serializeExtra,
  type ExtraBody,
} from '../lib/aiProviders';
import {
  applyCapabilityOverride,
  buildCardInstruction,
  getCapability,
  type Capability,
} from '../lib/capabilities';
import { CAPABILITY, CATEGORY } from '../lib/keys';
import {
  parseContentRefs,
  resolveContentRefs,
  resolveSources,
  type ContentRef,
} from '../lib/contentRefs';
import {
  parseSessionConfig,
  serializeSessionConfig,
  type SessionConfig,
} from '../lib/sessionConfig';
import { chooseModel, parseSceneModel, type SceneModelJson } from '../lib/sceneModel';
import { modelMaxOutputTokens } from '../lib/modelLimits';
import { isBrokenReply, parseReply } from '../lib/reply';
import {
  chatOnce,
  isConnectionError,
  streamChat,
  type ChatMessage,
} from '../lib/sse';
import { buildSystem, protocolForOutput, renderRelated } from './contextBuilder';
import { parseTurnContext } from '../lib/turnContext';
import { makeTitle } from './sessionUtils';

export type ConversationDelta = {
  messageId: string;
  content: string;
  status: AiMessageStatus;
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
};

type Listener = (delta: ConversationDelta) => void;

const runtimes = new Map<string, Runtime>();
const listeners = new Map<string, Set<Listener>>();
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

/**
 * Resolve which provider + model a session should use (see `chooseModel`):
 *   session binding → model override → last used → first provider.
 */
export async function resolveModelChoice(
  db: DB,
  session: AiSessionRow,
  modelOverride?: SceneModelJson,
): Promise<{ config: AiConfigRow | null; model: string }> {
  const configs = await listConfigs(db);
  const last = await getLastUsedModel(db);
  const choice = chooseModel({ configs, sceneModel: modelOverride, session, lastUsed: last });
  const config = choice.configId
    ? configs.find(row => row.id === choice.configId) ?? null
    : null;
  return { config, model: choice.model };
}

/**
 * Overlay a model override on the provider defaults. `model` is the actually
 * selected model, used to look up its built-in output ceiling, which is
 * authoritative over any configured `max_tokens`.
 */
export function applySceneModelOverrides(
  config: AiConfigRow,
  sceneModel: SceneModelJson,
  model?: string,
): AiConfigRow {
  const builtinMax = modelMaxOutputTokens(model ?? config.model);
  if (Object.keys(sceneModel).length === 0 && builtinMax === undefined) {
    return config;
  }
  const extra = parseExtra(config.extra_json);
  const body: ExtraBody = { ...(extra.body ?? {}) };
  if (sceneModel.top_p !== undefined) {
    body.top_p = sceneModel.top_p;
  }
  if (sceneModel.thinking) {
    body.thinking = sceneModel.thinking;
    if (sceneModel.thinking.type === 'disabled') {
      delete body.reasoning_effort;
    }
  }
  if (sceneModel.reasoning_effort) {
    body.reasoning_effort = sceneModel.reasoning_effort;
  }
  const nextExtra = { ...extra };
  if (Object.keys(body).length > 0) {
    nextExtra.body = body;
  } else {
    delete nextExtra.body;
  }
  return {
    ...config,
    temperature: sceneModel.temperature ?? config.temperature,
    max_tokens: builtinMax ?? sceneModel.max_tokens ?? config.max_tokens,
    extra_json: serializeExtra(nextExtra),
  };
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

type SessionSetup = {
  capabilityKey: string;
  presetId: string | null;
  configJson: string;
  categoryId: string | null;
};

/** Build the initial capability/attachments/config for a session. */
async function buildSetup(
  db: DB,
  bookId: string | null,
  capabilityKey: string,
  preset: PresetRow | null,
  categoryId?: string,
  mode: CardGenMode = 'edit',
): Promise<SessionSetup> {
  if (preset) {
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
      presetId: preset.id,
      configJson: serializeSessionConfig(config),
      categoryId: null,
    };
  }

  // Generic card generation: build the instruction / attachments for the
  // target category at setup time (works for preset and custom categories).
  if (capabilityKey === CAPABILITY.card && categoryId) {
    const category = await getCategory(db, categoryId);
    if (category) {
      const isDocument = category.view === 'document';
      const instruction = buildCardInstruction(category.name, category.key, isDocument);
      const attachments: ContentRef[] = [];

      if (isDocument) {
        // 单文档恒为「更新」：内容为空时给模板结构，非空时给自身正文（互斥）。
        // 互斥地附加 work/world：作品不带 work、世界观不带 world，其余两者都带。
        const doc = await getDocumentItem(db, category.id);
        const hasContent = !!doc && doc.content_md.trim().length > 0;
        if (hasContent && doc) {
          attachments.push({ kind: 'card', id: doc.id });
        } else if (category.card_template_id) {
          attachments.push({ kind: 'template', id: category.card_template_id });
        }
        const contextKeys = [CATEGORY.work, CATEGORY.world].filter(
          key => key !== category.key,
        );
        attachments.push(
          ...(await resolveSources(
            db,
            bookId,
            contextKeys.map(key => ({ kind: 'cards' as const, key })),
          )),
        );
      } else {
        // 卡片列表：添加带模板结构，更新不带模板（当前卡经 itemId 作 @）。
        if (mode === 'create' && category.card_template_id) {
          attachments.push({ kind: 'template', id: category.card_template_id });
        }
        attachments.push(
          ...(await resolveSources(db, bookId, [
            { kind: 'cards', key: CATEGORY.work },
            { kind: 'cards', key: CATEGORY.world },
          ])),
        );
      }

      const config: SessionConfig = { attachments, instruction, categoryId };
      return {
        capabilityKey: CAPABILITY.card,
        presetId: null,
        configJson: serializeSessionConfig(config),
        categoryId,
      };
    }
  }

  const capability = getCapability(capabilityKey) ?? getCapability('chat');
  if (!capability) {
    throw new Error('未知能力');
  }
  const attachments = await resolveSources(db, bookId, capability.sources);
  const config: SessionConfig = {
    attachments,
    instruction: '',
  };
  if (capability.model) {
    config.model = capability.model;
  }
  return {
    capabilityKey: capability.key,
    presetId: null,
    configJson: serializeSessionConfig(config),
    categoryId: null,
  };
}

/** Card-generation entry semantics: 添加 (create) vs 更新 (edit). */
export type CardGenMode = 'create' | 'edit';

export type OpenSessionOptions = {
  capabilityKey?: string;
  presetId?: string | null;
  categoryId?: string;
  mode?: CardGenMode;
};

/**
 * Open a session bound to a capability/preset/category, reusing the book's empty
 * session when possible. Reuse only happens when the binding (capability, preset
 * and — for card generation — category) matches; otherwise a new session is
 * created (different category ⇒ different session).
 */
export async function openSession(
  bookId: string | null,
  options: OpenSessionOptions = {},
): Promise<AiSessionRow> {
  const db = await getDb();
  const desiredPresetId = options.presetId ?? null;
  const preset = desiredPresetId ? await getPreset(db, desiredPresetId) : null;
  const capabilityKey = preset
    ? preset.capability_key
    : options.capabilityKey ?? CAPABILITY.chat;

  const setup = await buildSetup(db, bookId, capabilityKey, preset, options.categoryId, options.mode);

  const empty = await findEmpty(db, bookId);
  if (empty && !(await hasMessages(db, empty.id))) {
    const emptyCategoryId = parseSessionConfig(empty.config_json).categoryId ?? null;
    const same =
      empty.capability_key === setup.capabilityKey &&
      (empty.preset_id ?? null) === setup.presetId &&
      emptyCategoryId === setup.categoryId;
    if (same) {
      return empty;
    }
    // Different binding: a card session (or a mismatched category) starts fresh
    // instead of mutating another category's empty conversation in place.
    if (setup.categoryId !== null || emptyCategoryId !== null) {
      return createSession(db, {
        bookId,
        capabilityKey: setup.capabilityKey,
        presetId: setup.presetId,
        configJson: setup.configJson,
      });
    }
    await setSetup(db, empty.id, setup);
    return {
      ...empty,
      capability_key: setup.capabilityKey,
      preset_id: setup.presetId,
      config_json: setup.configJson,
    };
  }

  return createSession(db, {
    bookId,
    capabilityKey: setup.capabilityKey,
    presetId: setup.presetId,
    configJson: setup.configJson,
  });
}

/**
 * Open a 导向 stage's session: reuse that capability's most recent session in
 * the book, or create a fresh one when none exists (or `forceNew` is set). This
 * keeps each stage bound to its own capability conversation, instead of every
 * stage racing over the book's single empty session.
 */
export async function openStageSession(
  db: DB,
  bookId: string,
  capabilityKey: string,
  options: { forceNew?: boolean } = {},
): Promise<AiSessionRow> {
  if (!options.forceNew) {
    const existing = await findLatestByCapability(db, bookId, capabilityKey);
    if (existing) {
      return existing;
    }
  }
  const setup = await buildSetup(db, bookId, capabilityKey, null);
  return createSession(db, {
    bookId,
    capabilityKey: setup.capabilityKey,
    presetId: setup.presetId,
    configJson: setup.configJson,
  });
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
  const capabilityKey = preset ? preset.capability_key : options.capabilityKey ?? 'chat';
  const setup = await buildSetup(db, session.book_id, capabilityKey, preset);
  await setSetup(db, session.id, setup);
  return {
    ...session,
    capability_key: setup.capabilityKey,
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
  if (runtimes.get(session.id)?.streaming) {
    return;
  }

  const db = await getDb();
  const current = (await getSession(db, session.id)) ?? session;
  const capability: Capability =
    applyCapabilityOverride(
      getCapability(current.capability_key) ?? (getCapability('chat') as Capability),
      await getCapabilityOverride(db, current.capability_key),
    );
  const config = parseSessionConfig(current.config_json);
  const modelOverride = mergeModelOverride(capability.model, config.model);
  const { config: provider, model } = await resolveModelChoice(db, current, modelOverride);
  if (!provider) {
    throw new Error('请先在设置 · AI 配置里添加模型');
  }

  // Freeze on the first turn: assemble once, then reuse the snapshot verbatim.
  let system: string | null;
  if (current.turn_count > 0 && current.system_snapshot !== null) {
    system = current.system_snapshot;
  } else {
    const prompt =
      [capability.prompt, config.instruction]
        .filter(part => part && part.trim())
        .join('\n\n') || null;
    system = await buildSystem(db, {
      bookId: current.book_id,
      prompt,
      refs: [],
      protocol: protocolForOutput(capability.output),
    });
    await setSnapshot(db, current.id, system);
  }
  if (current.turn_count === 0) {
    await setTitle(db, current.id, makeTitle(text));
  }

  // This turn's tags: explicit refs, or (legacy callers) the session's initial
  // associations on the first turn only — later turns rely on history.
  const turnRefs =
    refs ?? (current.turn_count === 0 ? config.attachments : []);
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
  await createMessage(db, {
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
  const messages: ChatMessage[] = [];
  if (system) {
    messages.push({ role: 'system', content: system });
  }
  for (const message of history) {
    if (message.id === assistant.id) {
      continue;
    }
    if (message.role === 'system' || !message.content) {
      continue;
    }
    // Drop truncated/broken JSON replies from earlier turns — feeding them back
    // makes the model imitate the broken output and stop early.
    if (message.role === 'assistant' && isBrokenReply(message.content)) {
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
    }
    messages.push({ role: message.role, content });
  }

  const runtime: Runtime = {
    sessionId: current.id,
    streaming: true,
    abort: null,
    draftMessageId: assistant.id,
    buffer: '',
    lastFlushed: '',
    flushTimer: null,
    turnCount: current.turn_count,
  };
  runtimes.set(current.id, runtime);
  notify(current.id, { messageId: assistant.id, content: '', status: 'streaming' });

  const flush = async (status: AiMessageStatus) => {
    if (runtime.buffer === runtime.lastFlushed && status === 'streaming') {
      return;
    }
    runtime.lastFlushed = runtime.buffer;
    try {
      await updateContent(db, assistant.id, runtime.buffer);
    } catch (error) {
      console.log('[Moxia] flush AI message failed', error);
    }
    notify(current.id, { messageId: assistant.id, content: runtime.buffer, status });
  };

  runtime.flushTimer = setInterval(() => {
    flush('streaming').catch(error => console.log('[Moxia] AI flush failed', error));
  }, 120);

  const finalize = async (status: AiMessageStatus, errorMessage?: string) => {
    if (!runtime.streaming) {
      return;
    }
    runtime.streaming = false;
    if (runtime.flushTimer) {
      clearInterval(runtime.flushTimer);
      runtime.flushTimer = null;
    }
    runtime.abort = null;
    runtimes.delete(current.id);
    try {
      const replyType = parseReply(runtime.buffer).type;
      const meta = {
        ...baseMeta,
        type: replyType,
        ...(errorMessage ? { error: errorMessage } : {}),
      };
      await updateContent(db, assistant.id, runtime.buffer);
      await setStatus(db, assistant.id, status, JSON.stringify(meta));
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

  const requestConfig = {
    ...applySceneModelOverrides(provider, modelOverride ?? {}, model),
    model,
  };

  const startFallback = () => {
    chatOnce(requestConfig, messages)
      .then(full => {
        if (!runtime.streaming) {
          return;
        }
        runtime.buffer = full;
        notify(current.id, {
          messageId: assistant.id,
          content: full,
          status: 'streaming',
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
      messages,
      onDelta: delta => {
        runtime.buffer += delta;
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
