import { listConfigs } from '../db/repos/aiConfigs';
import { getScene } from '../db/repos/scenes';
import { getLastUsedModel } from '../db/repos/settings';
import { presetSceneId } from '../db/presets';
import { getDb } from '../db/db';
import { chatOnce } from '../lib/sse';
import { chooseModel, parseSceneModel } from '../lib/sceneModel';
import { applySceneModelOverrides } from './conversationStore';
import { buildSystem } from './contextBuilder';
import { buildSummaryMessages, SUMMARY_SYSTEM_PROMPT } from './summaryMessages';

export {
  SUMMARY_MAX_CONTENT,
  SUMMARY_SYSTEM_PROMPT,
  buildSummaryMessages,
  truncateSummaryContent,
} from './summaryMessages';

/**
 * One-shot, non-streaming chapter summary. Runs against the built-in global
 * 「生成摘要」 scene (`type='summary'`), so its system prompt / model / output
 * template are user-editable exactly like other scenes. The chapter to
 * summarize is provided by the caller (the editor) — a scene never knows about
 * chapters.
 */
export async function generateSummary(input: {
  chapterTitle: string;
  content: string;
}): Promise<string> {
  if (!input.content.trim()) {
    throw new Error('正文为空，无法生成摘要');
  }

  const db = await getDb();
  const scene = await getScene(db, presetSceneId('summary'));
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

  const system = scene
    ? (await buildSystem(db, scene.id)) ?? SUMMARY_SYSTEM_PROMPT
    : SUMMARY_SYSTEM_PROMPT;

  const messages = buildSummaryMessages(input.chapterTitle, input.content, system);
  const requestConfig = {
    ...applySceneModelOverrides(config, sceneModel),
    model: choice.model,
  };
  const text = await chatOnce(requestConfig, messages);
  return text.trim();
}
