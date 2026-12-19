/**
 * Rough token estimation for the context-usage ring.
 *
 * No tokenizer ships with the app, so this uses a cheap heuristic that is good
 * enough for a visual gauge:
 *   - CJK characters ≈ 1 token each
 *   - everything else ≈ 1 token per 4 characters
 * It is intentionally approximate and never used for request logic.
 */

import { parseTurnContext } from '../turn/turnContext';

const CJK =
  /[\u2e80-\u2eff\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/g;

export function estimateTokens(text: string | null | undefined): number {
  if (!text) {
    return 0;
  }
  const cjkCount = (text.match(CJK) ?? []).length;
  const rest = text.length - cjkCount;
  return cjkCount + Math.ceil(rest / 4);
}

type EstimateMessage = {
  role: string;
  content: string;
  context_json?: string | null;
};

/**
 * Estimate the whole request (system + history), re-attaching each user turn's
 * frozen `@` render exactly as `conversationStore.send` does.
 */
export function estimateRequestTokens(
  system: string | null,
  messages: EstimateMessage[],
): number {
  let used = estimateTokens(system);
  for (const message of messages) {
    if (!message.content) {
      continue;
    }
    let text = message.content;
    if (message.role === 'user') {
      const turn = parseTurnContext(message.context_json ?? null);
      if (turn.render) {
        text = `${text}\n\n${turn.render}`;
      }
      if (turn.hint) {
        text = `${text}\n\n${turn.hint}`;
      }
    }
    used += estimateTokens(text) + 4;
  }
  return used;
}
