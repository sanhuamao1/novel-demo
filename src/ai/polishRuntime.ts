import { listConfigs } from '../db/repos/aiConfigs';
import { getCapabilityOverride } from '../db/repos/capabilityOverrides';
import { getLastUsedModel } from '../db/repos/settings';
import { getDb } from '../db/db';
import { streamChat } from '../lib/sse';
import { chooseModel } from '../lib/sceneModel';
import { applyCapabilityOverride, getCapability } from '../lib/capabilities';
import { buildSystem, protocolForOutput } from './contextBuilder';
import { applySceneModelOverrides } from './conversationStore';
import { buildPolishMessages } from './polishMessages';

export type PolishArgs = {
  bookId: string;
  chapterId: string;
  /** Capability to run (typically `'polish'`). */
  capabilityKey: string;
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
 * The system prompt comes from the capability registry (plus any global
 * advanced prompt override). The returned function aborts the request.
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
      const base = getCapability(args.capabilityKey) ?? getCapability('polish');
      if (!base) {
        throw new Error('未知能力');
      }
      const capability = applyCapabilityOverride(
        base,
        await getCapabilityOverride(db, base.key),
      );
      const configs = await listConfigs(db);
      const lastUsed = await getLastUsedModel(db);
      const choice = chooseModel({
        configs,
        sceneModel: capability.model,
        session: null,
        lastUsed,
      });
      const config = choice.configId
        ? configs.find(row => row.id === choice.configId) ?? null
        : null;
      if (!config || !choice.model) {
        throw new Error('请先在设置 · AI 配置里添加模型');
      }

      const system = await buildSystem(db, {
        bookId: args.bookId,
        prompt: capability.prompt,
        refs: [],
        protocol: protocolForOutput(capability.output),
      });
      if (cancelled) {
        return;
      }
      const messages = buildPolishMessages(system, args.selection, args.direction);
      const requestConfig = {
        ...applySceneModelOverrides(config, capability.model ?? {}, choice.model),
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
