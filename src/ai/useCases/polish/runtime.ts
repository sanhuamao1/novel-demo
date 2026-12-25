import { getCapabilityOverride } from '../../../db/repos/capabilityOverrides';
import { getDb } from '../../../db/db';
import { streamChat } from '../../core/transport/sse';
import { applyCapabilityOverride, getCapability } from '../../prompts/capabilities';
import { buildSystem } from '../../context/related/renderer';
import { createReadScope } from '../../context/scope/readScope';
import { resolveProvider } from '../../core/providers/resolveProvider';
import { buildPolishMessages } from './messages';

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
      const { requestConfig } = await resolveProvider(db, { sceneModel: capability.model });

      const system = await buildSystem(db, {
        bookId: args.bookId,
        scope: createReadScope({ mode: 'writing', bookId: args.bookId, chapterId: args.chapterId }),
        prompt: capability.prompt,
        refs: [],
      });
      if (cancelled) {
        return;
      }
      const messages = buildPolishMessages(system, args.selection, args.direction);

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
