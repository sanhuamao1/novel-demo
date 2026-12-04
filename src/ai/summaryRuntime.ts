import { listConfigs } from '../db/repos/aiConfigs';
import { getCapabilityOverride } from '../db/repos/capabilityOverrides';
import { getLastUsedModel } from '../db/repos/settings';
import { getDb } from '../db/db';
import { chatOnce } from '../lib/sse';
import { chooseModel } from '../lib/sceneModel';
import { applyCapabilityOverride, getCapability } from '../lib/capabilities';
import { applySceneModelOverrides } from './conversationStore';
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

  const configs = await listConfigs(db);
  const lastUsed = await getLastUsedModel(db);
  const choice = chooseModel({
    configs,
    sceneModel: capability?.model,
    session: null,
    lastUsed,
  });
  const config = choice.configId
    ? configs.find(row => row.id === choice.configId) ?? null
    : null;
  if (!config || !choice.model) {
    throw new Error('请先在设置 · AI 配置里添加模型');
  }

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
  const requestConfig = {
    ...applySceneModelOverrides(config, capability?.model ?? {}, choice.model),
    model: choice.model,
  };
  const text = await chatOnce(requestConfig, messages);
  return text.trim();
}
