/** Helpers for reading the `ai_messages.meta_json` envelope. */

export type MessageMeta = {
  /** True when the scene's bound output template renders JSON cards. */
  isCards: boolean;
  sceneId: string | null;
  error: string | null;
};

const EMPTY: MessageMeta = {
  isCards: false,
  sceneId: null,
  error: null,
};

function asField(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** Safely parse `meta_json`; malformed / missing input yields an empty meta. */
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
  // `isCards` is the current field; older rows stored `outputTemplateKey`.
  const isCards =
    typeof source.isCards === 'boolean'
      ? source.isCards
      : source.outputTemplateKey === 'output_cards';
  return {
    isCards,
    sceneId: asField(source.sceneId),
    error: asField(source.error),
  };
}
