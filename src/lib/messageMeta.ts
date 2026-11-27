/** Helpers for reading the `ai_messages.meta_json` envelope. */

export type MessageMeta = {
  /** `builtin_key` of the scene's bound output template (`output_cards` / `output_text`). */
  outputTemplateKey: string | null;
  sceneId: string | null;
  categoryAnchorId: string | null;
  error: string | null;
};

const EMPTY: MessageMeta = {
  outputTemplateKey: null,
  sceneId: null,
  categoryAnchorId: null,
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
  return {
    outputTemplateKey: asField(source.outputTemplateKey),
    sceneId: asField(source.sceneId),
    categoryAnchorId: asField(source.categoryAnchorId),
    error: asField(source.error),
  };
}
