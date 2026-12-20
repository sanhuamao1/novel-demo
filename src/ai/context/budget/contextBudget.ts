import { modelContextWindow } from '../../core/providers/modelLimits';
import type { ChatMessage, ChatTool } from '../../core/transport/sse';
import { estimateTokens } from './tokenEstimate';

/** Leave room for the response and estimation error. Unknown models use a conservative window. */
export function contextBudget(model: string, requestedOutput: number, ceiling?: number) {
  const window = modelContextWindow(model) ?? 128_000;
  const output = Math.max(1, Math.min(Number.isFinite(requestedOutput) ? Math.floor(requestedOutput) : 4096, Math.floor(window / 4)));
  const input = Math.max(0, Math.min(window - output - Math.ceil(window * 0.05), ceiling ?? Infinity));
  return { window, output, input };
}

export function estimateMessages(messages: ChatMessage[], tools?: ChatTool[] | null): number {
  return messages.reduce((total, message) => total + 4 + estimateTokens(message.content) +
    estimateTokens(message.tool_call_id) +
    (message.tool_calls ?? []).reduce((n, call) => n + 8 + estimateTokens(JSON.stringify(call)), 0),
  estimateTokens(tools ? JSON.stringify(tools) : ''));
}

/** Shorten old tool results without breaking assistant/tool message pairing. */
export function trimToolResults(messages: ChatMessage[], target: number, tools?: ChatTool[] | null): ChatMessage[] {
  const out = messages.map(m => ({ ...m }));
  for (let i = 0; i < out.length && estimateMessages(out, tools) > target; i++) {
    const m = out[i];
    if (m.role === 'tool' && m.content && m.content.length > 200) {
      out[i] = { ...m, content: '[工具结果因上下文预算省略，可重新读取]' };
    }
  }
  return out;
}
