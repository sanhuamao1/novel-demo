/** Helpers for reading the `ai_messages.meta_json` envelope. */

import type { ReplyType } from './reply';

export type MessageMeta = {
  /** Reply kind recorded when the message finished streaming. */
  type: ReplyType;
  sceneId: string | null;
  error: string | null;
};

const EMPTY: MessageMeta = {
  type: 'text',
  sceneId: null,
  error: null,
};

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
    sceneId: asField(source.sceneId),
    error: asField(source.error),
  };
}
