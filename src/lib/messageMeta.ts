/** Helpers for reading the `ai_messages.meta_json` envelope. */

import type { ReplyType } from './reply';

export type MessageMeta = {
  /** Reply kind recorded when the message finished streaming. */
  type: ReplyType;
  capabilityKey: string | null;
  error: string | null;
  /** Cards from this reply have been adopted via the review page. */
  adopted: boolean;
  /** Per-card adoption (idea variant): indices of cards adopted from this reply. */
  adoptedIndices: number[];
};

const EMPTY: MessageMeta = {
  type: 'text',
  capabilityKey: null,
  error: null,
  adopted: false,
  adoptedIndices: [],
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
    source.type === 'cards' || source.type === 'question' ? source.type : 'text';
  return {
    type,
    capabilityKey: asField(source.capabilityKey),
    error: asField(source.error),
    adopted: source.adopted === true,
    adoptedIndices: readAdoptedIndices(source.adoptedIndices),
  };
}
