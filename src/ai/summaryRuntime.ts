import { getCapabilityOverride } from '../db/repos/capabilityOverrides';
import { getDb } from '../db/db';
import { chatOnce } from '../lib/sse';
import { applyCapabilityOverride, getCapability } from '../lib/capabilities';
import { resolveProvider } from './provider';
import { buildSystem, protocolForOutput } from './contextBuilder';
import { buildSummaryMessages, SUMMARY_SYSTEM_PROMPT } from './summaryMessages';

export { SUMMARY_SYSTEM_PROMPT, buildSummaryMessages } from './summaryMessages';

/**
 * One-shot, non-streaming chapter summary. Runs against the built-in `summary`
 * capability. The chapter body is supplied as the `chapter:current` runtime
 * association rather than being hard-coded into the user message.
 */
export async function generateSummary(input: {
  chapterTitle: string;
  content: string;
}): Promise<string> {
  if (!input.content.trim()) {
    throw new Error('正文为空，无法生成摘要');
  }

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
        bookId: null,
        prompt: capability.prompt,
        refs: [{ kind: 'chapter', id: 'current' }],
        protocol: protocolForOutput(capability.output),
        runtime: {
          chapter: { title: input.chapterTitle, content: input.content },
        },
      })
    : SUMMARY_SYSTEM_PROMPT;

  const messages = buildSummaryMessages(system);
  const { content } = await chatOnce(requestConfig, messages);
  return content.trim();
}
