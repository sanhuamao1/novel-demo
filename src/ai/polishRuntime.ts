import { listConfigs } from '../db/repos/aiConfigs';
import { getScene } from '../db/repos/scenes';
import { getLastUsedModel } from '../db/repos/settings';
import { getDb } from '../db/db';
import { streamChat } from '../lib/sse';
import { chooseModel, parseSceneModel } from '../lib/sceneModel';
import { applySceneModelOverrides } from './conversationStore';
import { buildSystem } from './contextBuilder';
import { buildPolishMessages } from './polishMessages';

export type PolishArgs = {
  bookId: string;
  chapterId: string;
  /** `type='menu'` scene (may be a global scene such as 「润色」). */
  sceneId: string;
  /** The selected source text. */
  selection: string;
  /** Optional extra steer from the popover input. */
  direction?: string;
  onDelta: (delta: string) => void;
  onDone: () => void;
  onError: (error: Error) => void;
};

/**
 * One-shot streaming polish. Does not create a session or persist anything;
 * the popover owns the result and aborts/discards it on close.
 *
 * The system prompt comes from `contextBuilder.buildSystem` so `@`-referenced
 * cards/templates and the bound output template match the scene editor preview.
 * The returned function aborts the request (or cancels setup before it starts).
 */
export function runPolish(args: PolishArgs): () => void {
  let cancelled = false;
  let abortStream: (() => void) | null = null;

  const fail = (error: unknown) => {
    if (cancelled) {
      return;
    }
    cancelled = true;
    args.onError(error instanceof Error ? error : new Error(String(error)));
  };

  (async () => {
    try {
      const db = await getDb();
      const scene = await getScene(db, args.sceneId);
      if (cancelled) {
        return;
      }
      const sceneModel = parseSceneModel(scene?.scene_model_json);
      const configs = await listConfigs(db);
      const lastUsed = await getLastUsedModel(db);
      const choice = chooseModel({ configs, sceneModel, session: null, lastUsed });
      const config = choice.configId
        ? configs.find(row => row.id === choice.configId) ?? null
        : null;
      if (!config || !choice.model) {
        throw new Error('请先在设置 · AI 配置里添加模型');
      }

      const system = scene ? await buildSystem(db, args.sceneId) : null;
      if (cancelled) {
        return;
      }
      const messages = buildPolishMessages(system, args.selection, args.direction);
      const requestConfig = {
        ...applySceneModelOverrides(config, sceneModel),
        model: choice.model,
      };

      abortStream = streamChat({
        config: requestConfig,
        messages,
        onDelta: delta => {
          if (!cancelled) {
            args.onDelta(delta);
          }
        },
        onDone: () => {
          if (cancelled) {
            return;
          }
          cancelled = true;
          abortStream = null;
          args.onDone();
        },
        onError: error => {
          if (cancelled) {
            return;
          }
          cancelled = true;
          abortStream = null;
          args.onError(error);
        },
      });
      if (cancelled) {
        abortStream();
        abortStream = null;
      }
    } catch (error) {
      fail(error);
    }
  })();

  return () => {
    cancelled = true;
    abortStream?.();
    abortStream = null;
  };
}
