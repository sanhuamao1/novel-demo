import { getCapabilityOverride } from '../../../db/repos/capabilityOverrides';
import { getDb } from '../../../db/db';
import { streamChat } from '../../core/transport/sse';
import { applyCapabilityOverride, getCapability } from '../../prompts/capabilities';
import { resolveProvider } from '../../core/providers/resolveProvider';
import { buildSystem } from '../../context/related/renderer';
import { createReadScope } from '../../context/scope/readScope';
import { buildSummaryMessages, SUMMARY_SYSTEM_PROMPT } from './messages';

export { SUMMARY_SYSTEM_PROMPT, buildSummaryMessages } from './messages';

export type StreamSummaryArgs = {
  bookId: string | null;
  chapterId: string;
  chapterTitle: string;
  content: string;
  onDelta: (delta: string) => void;
  onDone: () => void;
  onError: (error: Error) => void;
};

/**
 * Streaming chapter summary. Runs against the built-in `summary` capability; the
 * chapter body is supplied as the `chapter:current` runtime association rather
 * than being hard-coded into the user message. Returns an abort function.
 */
export function streamSummary(args: StreamSummaryArgs): () => void {
  let cancelled = false;
  let abortStream: (() => void) | null = null;

  const fail = (error: unknown) => {
    if (cancelled) {
      return;
    }
    cancelled = true;
    abortStream = null;
    args.onError(error instanceof Error ? error : new Error(String(error)));
  };

  (async () => {
    if (!args.content.trim()) {
      fail(new Error('正文为空，无法生成摘要'));
      return;
    }
    try {
      const db = await getDb();
      const base = getCapability('summary');
      const capability = base
        ? applyCapabilityOverride(base, await getCapabilityOverride(db, base.key))
        : null;

      const { requestConfig } = await resolveProvider(db, {
        sceneModel: capability?.model,
      });

      const system = capability
        ? await buildSystem(db, {
            bookId: args.bookId,
            scope: createReadScope({ mode: 'writing', bookId: args.bookId, chapterId: args.chapterId }),
            prompt: capability.prompt,
            refs: [{ kind: 'chapter', id: 'current' }],
            runtime: {
              chapter: { title: args.chapterTitle, content: args.content },
            },
          })
        : SUMMARY_SYSTEM_PROMPT;
      if (cancelled) {
        return;
      }

      abortStream = streamChat({
        config: requestConfig,
        messages: buildSummaryMessages(system),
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
        onError: error => fail(error),
      });
      if (cancelled) {
        abortStream?.();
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
