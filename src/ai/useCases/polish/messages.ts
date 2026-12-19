import type { ChatMessage } from '../../core/transport/sse';

/** Optional extra steer typed below the result; appended as a second user turn. */
export function buildPolishMessages(
  system: string | null,
  selection: string,
  direction?: string | null,
): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (system && system.trim()) {
    messages.push({ role: 'system', content: system });
  }
  messages.push({ role: 'user', content: selection });
  const steer = direction?.trim();
  if (steer) {
    messages.push({ role: 'user', content: `补充方向：${steer}` });
  }
  return messages;
}
