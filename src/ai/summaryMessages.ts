import type { ChatMessage } from '../lib/sse';
import { SUMMARY_SCENE_PROMPT } from '../db/presets';

/** Fallback when the built-in summary scene is missing (old/edge data). */
export const SUMMARY_SYSTEM_PROMPT = SUMMARY_SCENE_PROMPT;

/**
 * The chapter itself is injected through the scene's "前置环境" (`context_json`),
 * so the user turn is just a minimal instruction — no chapter body here.
 */
export const SUMMARY_USER_INSTRUCTION = '请根据前置环境生成摘要。';

export function buildSummaryMessages(systemPrompt: string | null): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (systemPrompt && systemPrompt.trim()) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: SUMMARY_USER_INSTRUCTION });
  return messages;
}
