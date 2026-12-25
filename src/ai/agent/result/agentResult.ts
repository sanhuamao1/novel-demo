import { parseConnectionPlan, type ConnectionPlan } from '../../../domain/narrative/connectionPlan';
import type { ParsedCard } from '../../../lib/cards';
import { hasNarrativeIdentityField, hasUsableCardTitle, isNarrativeCategoryName, toParsedCards } from '../../../lib/cards';
import { normalizeQuestion, type ReplyQuestion } from '../../../lib/question';
import { isTerminalTool } from '../tools';

/**
 * The single thing an agent turn produces. Structured results arrive through the
 * terminal tools (`emit_cards` / `ask_question`); everything else is plain text.
 * Callers persist this into `ai_messages.meta_json` (cards/question) or
 * `ai_messages.content` (text).
 */
export type AgentResult =
  | { kind: 'text'; text: string }
  | { kind: 'cards'; items: ParsedCard[]; preamble?: string }
  | { kind: 'connections'; items: ParsedCard[]; plan: ConnectionPlan; preamble?: string }
  | { kind: 'rename'; cardId: string; newTitle: string; keepOldAlias: boolean; preamble?: string }
  | { kind: 'question'; question: ReplyQuestion; preamble?: string };

function parseArgs(rawArgs: string): Record<string, unknown> {
  if (!rawArgs || !rawArgs.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(rawArgs);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Convert a terminal tool call into an `AgentResult`, or `null` if `name` is not
 * a terminal tool / the arguments are unusable.
 */
export function agentResultFromTerminal(
  name: string,
  rawArgs: string,
): AgentResult | null {
  if (!isTerminalTool(name)) {
    return null;
  }
  const args = parseArgs(rawArgs);
  if (name === 'emit_cards') {
    if (!Array.isArray(args.items) || !args.items.length || args.items.some(item =>
      !item || typeof item !== 'object' || Array.isArray(item) ||
      !hasUsableCardTitle((item as Record<string, unknown>).title) ||
      (isNarrativeCategoryName((item as Record<string, unknown>).categoryName ??
        (item as Record<string, unknown>).categoryId ?? (item as Record<string, unknown>).category) &&
        hasNarrativeIdentityField(String((item as Record<string, unknown>).contentMd ??
          (item as Record<string, unknown>).content ?? ''))))) return null;
    const items = toParsedCards(args.items);
    return items.length === args.items.length ? { kind: 'cards', items } : null;
  }
  if (name === 'emit_connections') {
    const plan = parseConnectionPlan(args);
    return plan ? { kind: 'connections', items: [], plan } : null;
  }
  if (name === 'propose_rename') {
    const cardId = typeof args.cardId === 'string' ? args.cardId.trim() : '';
    const newTitle = typeof args.newTitle === 'string' ? args.newTitle.trim() : '';
    return cardId && newTitle && newTitle !== '未命名'
      ? { kind: 'rename', cardId, newTitle, keepOldAlias: args.keepOldAlias !== false } : null;
  }
  // ask_question
  if (!Array.isArray(args.options) || args.options.length === 0) {
    return null;
  }
  return { kind: 'question', question: normalizeQuestion(args) };
}
