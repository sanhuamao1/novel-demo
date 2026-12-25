/**
 * Per-turn associations ("@ tags") stored on a user message's `context_json`.
 *
 * 每轮重建系统消息。render 保留发送时的关联快照供界面展示，
 * 恢复历史时还须核对范围，写作与章节规划不复用旧消息。
 */
import type { ContentRef } from '../../../lib/contentRefs';
import { parseContentRefs } from '../../../lib/contentRefs';
import type { SourceInfo } from '../scope/readScope';

export type TurnSource = { label: string; source: SourceInfo };

export type TurnContext = {
  scopeKey?: string;
  sources?: TurnSource[];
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
  const sources = Array.isArray(source.sources) ? source.sources.filter((item): item is TurnSource =>
    !!item && typeof item.label === 'string' && typeof item.source?.id === 'string' &&
    ['card', 'chapter', 'continuity', 'event_plan', 'state', 'template', 'memory'].includes(item.source.kind) &&
    ['fact', 'reference', 'plan', 'draft', 'template'].includes(item.source.layer)) : [];
  return { refs, render, hint, sources,
    ...(typeof source.scopeKey === 'string' ? { scopeKey: source.scopeKey } : {}) };
}

/** Card ids referenced by a turn (used for the 新建 / 更新 whitelist). */
export function cardIdsOf(refs: ContentRef[]): string[] {
  return refs
    .filter((ref): ref is Extract<ContentRef, { kind: 'card' }> => ref.kind === 'card')
    .map(ref => ref.id);
}
