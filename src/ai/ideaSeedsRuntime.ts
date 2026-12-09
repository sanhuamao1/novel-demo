import { getDb } from '../db/db';
import { ONE_LINE_STORY_PROMPT } from '../db/prompts';
import { parseSeeds } from '../lib/ideaSeeds';
import { chatOnce } from '../lib/sse';
import { resolveProvider } from './provider';

/**
 * One-shot (non-streaming) generation of short story ideas for the empty
 * book-idea conversation. Uses the caller's chosen model when given, otherwise
 * the last-used / first configured model.
 */
export async function generateIdeaSeeds(
  count = 4,
  model?: { configId: string; model: string } | null,
): Promise<string[]> {
  const db = await getDb();
  // A chosen model is resolved as a session binding (validated/fallback same way).
  const { requestConfig } = await resolveProvider(db, {
    session: model ? { ai_config_id: model.configId, model: model.model } : null,
  });
  const { content } = await chatOnce(requestConfig, [
    { role: 'system', content: ONE_LINE_STORY_PROMPT },
    { role: 'user', content: `给我 ${count} 个不同题材的一句话故事灵感。` },
  ]);
  return parseSeeds(content, count);
}
