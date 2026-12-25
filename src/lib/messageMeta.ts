import { parseConnectionPlan, type ConnectionPlan } from '../domain/narrative/connectionPlan';
/** Helpers for reading the `ai_messages.meta_json` envelope. */

import { toParsedCards, type ParsedCard } from './cards';
import { normalizeQuestion, type ReplyQuestion } from './question';
import type { TurnSource } from '../ai/context/turn/turnContext';

export type MessageMeta = {
  /** Reply kind recorded when the message finished streaming. */
  type: 'text' | 'cards' | 'question' | 'connections' | 'rename';
  rename: { cardId: string; newTitle: string; keepOldAlias: boolean } | null;
  sources: TurnSource[];
  plan: ConnectionPlan | null;
  capabilityKey: string | null;
  error: string | null;
  /** Cards from this reply have been adopted via the review page. */
  adopted: boolean;
  /** Per-card adoption (idea variant): indices of cards adopted from this reply. */
  adoptedIndices: number[];
  /** Structured payloads (cards/question): the message `content` holds text only. */
  items: ParsedCard[];
  question: ReplyQuestion | null;
  reasoning: string;
  /** Display-only prose emitted before a cards/question tool call. */
  preamble: string;
};

const EMPTY: MessageMeta = {
  type: 'text',
  rename: null,
  sources: [],
  plan: null,
  capabilityKey: null,
  error: null,
  adopted: false,
  adoptedIndices: [],
  items: [],
  question: null,
  reasoning: '',
  preamble: '',
};

function readAdoptedIndices(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: number[] = [];
  for (const entry of value) {
    if (typeof entry === 'number' && Number.isInteger(entry) && entry >= 0) {
      out.push(entry);
    }
  }
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

function asField(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Safely parse `meta_json`; malformed / missing input yields empty fields. */
export function readMessageMeta(raw: string | null | undefined): MessageMeta {
  if (!raw) {
    return EMPTY;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!parsed || typeof parsed !== 'object') {
    return EMPTY;
  }
  const source = parsed as Record<string, unknown>;
  const type =
    source.type === 'cards' || source.type === 'question' || source.type === 'connections' || source.type === 'rename' ? source.type : 'text';
  const renameValue = source.rename && typeof source.rename === 'object' ? source.rename as Record<string, unknown> : null;
  const rename = renameValue && typeof renameValue.cardId === 'string' && typeof renameValue.newTitle === 'string'
    ? { cardId: renameValue.cardId, newTitle: renameValue.newTitle,
      keepOldAlias: renameValue.keepOldAlias !== false } : null;
  const items = toParsedCards(source.items);
  const question =
    source.question && typeof source.question === 'object'
      ? normalizeQuestion(source.question as Record<string, unknown>)
      : null;
  return {
    type,
    rename,
    sources: Array.isArray(source.sources) ? source.sources.filter((item): item is TurnSource =>
      !!item && typeof item.label === 'string' && typeof item.source?.id === 'string' &&
      typeof item.source?.layer === 'string') : [],
    plan: parseConnectionPlan(source.plan),
    capabilityKey: asField(source.capabilityKey),
    error: asField(source.error),
    adopted: source.adopted === true,
    adoptedIndices: readAdoptedIndices(source.adoptedIndices),
    items,
    question,
    reasoning: typeof source.reasoning === 'string' ? source.reasoning : '',
    preamble: typeof source.preamble === 'string' ? source.preamble : '',
  };
}
