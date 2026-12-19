/**
 * Per-turn associations ("@ tags") stored on a user message's `context_json`.
 *
 * The session's system prompt is frozen on the first turn and never changes;
 * every later turn only appends the user's text plus any newly tagged
 * content. `render` is the frozen Markdown snapshot captured at send time, so
 * editing a card later never rewrites past turns.
 */
import type { ContentRef } from '../../../lib/contentRefs';
import { parseContentRefs } from '../../../lib/contentRefs';

export type TurnContext = {
  /** Content refs tagged for this turn (cards / templates / chapters). */
  refs: ContentRef[];
  /** Frozen rendered related-content Markdown, captured at send time. */
  render: string;
  /** Hidden model-only instruction, appended after `render` in history. */
  hint: string;
};

const EMPTY: TurnContext = { refs: [], render: '', hint: '' };

/** Parse `context_json` into turn associations; malformed input yields empty. */
export function parseTurnContext(raw: string | null | undefined): TurnContext {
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
  const refs = Array.isArray(source.turnRefs)
    ? parseContentRefs(JSON.stringify(source.turnRefs))
    : [];
  const render = typeof source.turnRender === 'string' ? source.turnRender : '';
  const hint = typeof source.turnHint === 'string' ? source.turnHint : '';
  return { refs, render, hint };
}

/** Card ids referenced by a turn (used for the 新建 / 更新 whitelist). */
export function cardIdsOf(refs: ContentRef[]): string[] {
  return refs
    .filter((ref): ref is Extract<ContentRef, { kind: 'card' }> => ref.kind === 'card')
    .map(ref => ref.id);
}
