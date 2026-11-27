import type { ChatMessage } from '../lib/sse';
import { SUMMARY_SCENE_PROMPT } from '../db/presets';

/** Fallback when the built-in summary scene is missing (old/edge data). */
export const SUMMARY_SYSTEM_PROMPT = SUMMARY_SCENE_PROMPT;

/** Chapters longer than this are silently truncated before sending. */
export const SUMMARY_MAX_CONTENT = 12_000;

export function truncateSummaryContent(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > SUMMARY_MAX_CONTENT
    ? trimmed.slice(0, SUMMARY_MAX_CONTENT)
    : trimmed;
}

export function buildSummaryMessages(
  chapterTitle: string,
  content: string,
  systemPrompt: string = SUMMARY_SYSTEM_PROMPT,
): ChatMessage[] {
  const title = chapterTitle.trim() || '未命名章节';
  const body = truncateSummaryContent(content);
  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `章节标题：${title}\n\n正文：\n${body}` },
  ];
}
