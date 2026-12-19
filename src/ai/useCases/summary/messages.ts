import type { ChatMessage } from '../../core/transport/sse';
import { SUMMARY_PROMPT } from '../../../db/prompts';

/** Fallback when the summary capability prompt is unavailable. */
export const SUMMARY_SYSTEM_PROMPT = SUMMARY_PROMPT;

/**
 * The chapter is injected as a `chapter:current` association, so the user turn
 * is just a minimal instruction — no chapter body here.
 */
export const SUMMARY_USER_INSTRUCTION = '请根据关联内容生成摘要。';

export function buildSummaryMessages(systemPrompt: string | null): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (systemPrompt && systemPrompt.trim()) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: SUMMARY_USER_INSTRUCTION });
  return messages;
}
