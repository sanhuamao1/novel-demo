import { getDb } from '../db/db';
import { listConfigs } from '../db/repos/aiConfigs';
import { getLastUsedModel } from '../db/repos/settings';
import { ONE_LINE_STORY_PROMPT } from '../db/prompts';
import { parseSeeds } from '../lib/ideaSeeds';
import { chooseModel } from '../lib/sceneModel';
import { chatOnce } from '../lib/sse';

/**
 * One-shot (non-streaming) generation of short story ideas for the empty
 * book-idea conversation. Uses the last-used / first configured model.
 */
export async function generateIdeaSeeds(count = 4): Promise<string[]> {
  const db = await getDb();
  const configs = await listConfigs(db);
  const lastUsed = await getLastUsedModel(db);
  const choice = chooseModel({ configs, session: null, lastUsed });
  const config = choice.configId
    ? configs.find(row => row.id === choice.configId) ?? null
    : null;
  if (!config || !choice.model) {
    throw new Error('请先在设置 · AI 配置里添加模型');
  }
  const requestConfig = { ...config, model: choice.model };
  const raw = await chatOnce(requestConfig, [
    { role: 'system', content: ONE_LINE_STORY_PROMPT },
    { role: 'user', content: `给我 ${count} 个不同题材的一句话故事灵感。` },
  ]);
  return parseSeeds(raw, count);
}
