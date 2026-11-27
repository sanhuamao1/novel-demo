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
  getSession,
  hasMessages,
  setScene,
  setSnapshot,
  setTitle,
  setUnread,
  touch,
} from '../db/repos/aiSessions';
import { getScene } from '../db/repos/scenes';
import { getLastUsedModel } from '../db/repos/settings';
import { getTemplate } from '../db/repos/templates';
import type { AiConfigRow, AiMessageStatus, AiSessionRow } from '../db/types';
import { getDb } from '../db/db';
import { queryOne } from '../db/sql';
import {
  parseExtra,
  serializeExtra,
  type ExtraBody,
} from '../lib/aiProviders';
import { chooseModel, parseSceneModel, type SceneModelJson } from '../lib/sceneModel';
import {
  chatOnce,
  isConnectionError,
  streamChat,
  type ChatMessage,
} from '../lib/sse';
import { buildSystem } from './contextBuilder';
import { makeTitle, pickSessionToReuse } from './sessionUtils';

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
 *   session binding → scene binding → last used → first provider.
 * The model likewise: session override → scene model → last used → first.
 */
export async function resolveModelChoice(
  db: DB,
  session: AiSessionRow,
  sceneModel?: SceneModelJson,
): Promise<{ config: AiConfigRow | null; model: string }> {
  const configs = await listConfigs(db);
  const last = await getLastUsedModel(db);
  const choice = chooseModel({ configs, sceneModel, session, lastUsed: last });
  const config = choice.configId
    ? configs.find(row => row.id === choice.configId) ?? null
    : null;
  return { config, model: choice.model };
}

/** Overlay `scene_model_json` on the provider defaults (empty = no override). */
export function applySceneModelOverrides(
  config: AiConfigRow,
  sceneModel: SceneModelJson,
): AiConfigRow {
  if (Object.keys(sceneModel).length === 0) {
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
    max_tokens: sceneModel.max_tokens ?? config.max_tokens,
    extra_json: serializeExtra(nextExtra),
  };
}

/** Reuse the book's empty session when possible, otherwise create a fresh one. */
export async function openSession(
  bookId: string,
  presetSceneId: string | null = null,
): Promise<AiSessionRow> {
  const db = await getDb();
  const empty = await findEmpty(db, bookId);
  const reuse = pickSessionToReuse(empty, presetSceneId);
  if (reuse && !(await hasMessages(db, reuse.session.id))) {
    if (reuse.changed) {
      await setScene(db, reuse.session.id, reuse.sceneId);
    }
    return reuse.session;
  }
  return createSession(db, { bookId, sceneId: presetSceneId });
}

export async function send(session: AiSessionRow, input: string): Promise<void> {
  const text = input.trim();
  if (!text) {
    return;
  }
  if (runtimes.get(session.id)?.streaming) {
    return;
  }

  const db = await getDb();
  const current = (await getSession(db, session.id)) ?? session;
  const scene = current.scene_id ? await getScene(db, current.scene_id) : null;
  const sceneModel = parseSceneModel(scene?.scene_model_json);
  const { config, model } = await resolveModelChoice(db, current, sceneModel);
  if (!config) {
    throw new Error('请先在设置 · AI 配置里添加模型');
  }

  let system = current.system_snapshot;
  if (current.turn_count === 0) {
    system = await buildSystem(db, current.scene_id);
    await setSnapshot(db, current.id, system);
    await setTitle(db, current.id, makeTitle(text));
  }

  const outputTemplate = scene?.output_template_id
    ? await getTemplate(db, scene.output_template_id)
    : null;
  // Prefer an explicit session anchor; otherwise fall back to the category the
  // scene is bound to (so generated cards missing `categoryId` still land).
  const sceneCategory = current.scene_id
    ? await queryOne<{ id: string }>(
        db,
        'SELECT id FROM lore_categories WHERE scene_id = ? ORDER BY sort ASC, created_at ASC LIMIT 1',
        [current.scene_id],
      )
    : null;
  const anchorCategoryId =
    current.anchor_type === 'category' && current.anchor_id
      ? current.anchor_id
      : sceneCategory?.id ?? null;
  const baseMeta = {
    outputTemplateKey: outputTemplate?.builtin_key ?? null,
    sceneId: current.scene_id,
    categoryAnchorId: anchorCategoryId,
  };

  const contextJson = JSON.stringify({
    model,
    systemChars: system?.length ?? 0,
    sceneConfigId: sceneModel.configId ?? null,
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
    messages.push({ role: message.role, content: message.content });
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
      await updateContent(db, assistant.id, runtime.buffer);
      if (errorMessage) {
        await setStatus(
          db,
          assistant.id,
          status,
          JSON.stringify({ ...baseMeta, error: errorMessage }),
        );
      } else {
        await setStatus(db, assistant.id, status);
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

  const requestConfig = { ...applySceneModelOverrides(config, sceneModel), model };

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

export { makeTitle, pickSessionToReuse };
