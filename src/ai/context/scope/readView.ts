import type { DB } from '@op-engineering/op-sqlite';
import { queryAll } from '../../../db/sql';
import { CONTEXT_MAX_CHARS, resolveContentRefs, type ContentRef, type ResolvedBlock } from '../../../lib/contentRefs';
import { splitCardModule } from '../../../lib/cardModule';
import { type ReadScope, type SourceInfo, type NarrativeStateReader } from './readScope';
import { readNarrativeState } from '../../../db/repos/narrativeProjection';

export type ScopeCard = {
  id: string;
  title: string;
  content_md: string;
  aliases_json?: string | null;
  category_key: string | null;
  category_name: string;
  placement: string;
  chapter_count: number;
  in_chapter: number;
};

export type ScopeChapter = {
  id: string; book_id: string; title: string; content: string; outline: string;
  sort: number; created_at: number; volume_id?: string | null;
};
export type VisibleCard = ScopeCard & { source: SourceInfo };
export type VisibleChapter = ScopeChapter & { source: SourceInfo };
export type ReadView = {
  cards: VisibleCard[];
  chapters: VisibleChapter[];
  context: { label: string; content: string; source: SourceInfo }[];
  warning?: string;
};
export type ScopedBlock = ResolvedBlock & { source: SourceInfo };

const STAGE_CATEGORIES: Record<string, string[]> = {
  work: ['work', 'narrative_goal', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world'],
  character: ['work', 'character'],
  world: ['work', 'character', 'world', 'place', 'org', 'item'],
  overall: ['work', 'character', 'world', 'place', 'org', 'item', 'outline_overall', 'narrative_goal', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world', 'narrative_theme'],
  narrative: ['work', 'character', 'world', 'place', 'org', 'item', 'outline_overall',
    'narrative_goal', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world', 'narrative_theme', 'event', 'outline_volume'],
  volume: ['work', 'character', 'world', 'place', 'org', 'item', 'outline_overall', 'outline_volume', 'event', 'narrative_goal', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world', 'narrative_theme'],
  chapter: ['work', 'outline_overall', 'outline_volume', 'event', 'character', 'world', 'place', 'org', 'item', 'narrative_goal', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world', 'narrative_theme'],
  event: ['work', 'character', 'world', 'place', 'org', 'item', 'outline_overall', 'outline_volume', 'event',
    'narrative_goal', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world', 'narrative_theme'],
};
const LORE_KEYS = new Set(['character', 'place', 'org', 'item', 'world']);

/** 所有读取入口共用投影。未确认的事件和叙事正文不能作为写作事实。 */
export function projectReadView(
  scope: ReadScope, cards: ScopeCard[], chapters: ScopeChapter[],
): ReadView {
  const ordered = chapters.filter(c => c.book_id === scope.bookId)
    .sort((a, b) => a.sort - b.sort || a.created_at - b.created_at || a.id.localeCompare(b.id));
  const index = ordered.findIndex(c => c.id === scope.chapterId);
  const missingBoundary = !!scope.chapterId && index < 0;
  const view: ReadView = { cards: [], chapters: [], context: [] };
  if (missingBoundary || (scope.mode === 'writing' && !scope.chapterId)) {
    view.warning = '缺少有效章节边界，仅使用作者显式选择的资料。';
  }
  for (const card of cards) {
    if (scope.mode !== 'global' && card.category_key === 'event' && scope.excludedEventIds?.includes(card.id)) continue;
    const selected = scope.selectedCardIds.includes(card.id) ||
      (scope.mode === 'planning' && card.placement === 'narrative' && card.id === scope.targetLineId);
    const chapterVolume = scope.mode === 'planning' && index >= 0 &&
      card.category_key === 'outline_volume' && ordered[index].volume_id === card.id;
    const stageKeys = scope.stageKey ? STAGE_CATEGORIES[scope.stageKey] ?? [] : [];
    const stageAllowed = scope.mode === 'planning' && !scope.chapterId && !!card.category_key && stageKeys.includes(card.category_key) &&
      (!scope.targetLineId || card.placement !== 'narrative' || card.id === scope.targetLineId);
    const openPlanning = scope.mode === 'planning' && !scope.chapterId &&
      ((!scope.stageKey && !!card.category_key && (card.placement === 'narrative' ||
        ['event', 'outline_overall', 'outline_volume'].includes(card.category_key))) ||
       (!!scope.targetLineId && card.category_key === 'event'));
    const loreAllowed = scope.mode === 'planning' && !scope.stageKey && !scope.chapterId &&
      !!card.category_key && LORE_KEYS.has(card.category_key);
    const chapterPlan = scope.mode !== 'global' && index >= 0 && card.category_key === 'event' &&
      card.in_chapter === 1 && (card.chapter_count === 1 || !!scope.planEventIds?.includes(card.id));
    if (scope.mode !== 'global' && !selected && !stageAllowed && !loreAllowed && !openPlanning && !chapterPlan && !chapterVolume) continue;
    const layer = (loreAllowed || (stageAllowed && !!card.category_key && LORE_KEYS.has(card.category_key)))
      ? 'reference' : 'plan';
    const source: SourceInfo = { kind: chapterPlan ? 'event_plan' : 'card', id: card.id, layer,
      ...(chapterPlan ? { boundary: scope.chapterId } : {}) };
    const content = splitCardModule(card.content_md).template;
    view.cards.push({ ...card, content_md: content, source });
    if (chapterPlan && content.trim()) {
      view.context.push({ label: `本章关联事件计划 · ${card.title}`,
        content: content.slice(0, CONTEXT_MAX_CHARS), source });
    }
  }
  for (let i = 0; i < ordered.length; i++) {
    const chapter = ordered[i];
    const selected = scope.selectedChapterIds.includes(chapter.id);
    const current = index >= 0 && i === index;
    const prior = scope.mode === 'writing' && index > 0 && i === index - 1 && !scope.viewpoint;
    if (scope.mode !== 'global' && !selected && !current && !prior) continue;
    const layer = current || prior ? 'draft' : 'plan';
    // 自动衔接只允许读取上一章结尾。显式选择章节时才提供完整草稿。
    view.chapters.push({ ...chapter, content: prior && !selected ? chapter.content.slice(-2400) : chapter.content,
      source: { kind: 'chapter', id: chapter.id, layer, boundary: scope.chapterId } });
  }
  if (index >= 0 && scope.mode !== 'global') {
    const current = ordered[index];
    if (current.outline.trim()) view.context.push({ label: `本章章纲 · ${current.title}`,
      content: current.outline.slice(0, CONTEXT_MAX_CHARS),
      source: { kind: 'chapter', id: current.id, layer: 'plan', boundary: current.id } });
    if (current.content.trim()) view.context.push({ label: `本章已写正文 · ${current.title}`,
      content: current.content.slice(-CONTEXT_MAX_CHARS),
      source: { kind: 'chapter', id: current.id, layer: 'draft', boundary: current.id } });
    if (index > 0 && !scope.viewpoint) {
      const previous = ordered[index - 1];
      if (previous.content.trim()) view.context.push({ label: `上一章结尾 · ${previous.title}`,
        content: previous.content.slice(-2400),
        source: { kind: 'continuity', id: previous.id, layer: 'draft', boundary: current.id } });
      else view.warning = '上一章尚无正文，衔接信息缺失。';
    }
  }
  return view;
}

export async function loadReadView(
  db: DB, scope: ReadScope, states: NarrativeStateReader = { readAtBoundary: input => readNarrativeState(db, input) },
): Promise<ReadView> {
  if (!scope.bookId) return { cards: [], chapters: [], context: [] };
  const [cards, chapters] = await Promise.all([
    queryAll<ScopeCard>(db, `SELECT i.id, i.title, i.content_md, i.aliases_json,
      c.key AS category_key, c.name AS category_name, c.placement,
      (SELECT COUNT(*) FROM event_chapters ec WHERE ec.event_id = i.id) AS chapter_count,
      (SELECT COUNT(*) FROM event_chapters ec WHERE ec.event_id = i.id AND ec.chapter_id = ?) AS in_chapter
      FROM lore_items i JOIN lore_categories c ON c.id = i.category_id
      WHERE i.book_id = ? AND c.book_id = ?`, [scope.chapterId ?? null, scope.bookId, scope.bookId]),
    queryAll<ScopeChapter>(db, `SELECT id, book_id, title, content, outline, sort, created_at, volume_id
      FROM chapters WHERE book_id = ? ORDER BY sort, created_at, id`, [scope.bookId]),
  ]);
  const view = projectReadView(scope, cards, chapters);
  if (scope.mode !== 'global' && scope.chapterId &&
      view.chapters.some(c => c.id === scope.chapterId)) {
    const lineIds = new Set([scope.targetLineId, ...scope.selectedCardIds].filter((id): id is string => !!id));
    for (const card of cards) {
      if (card.placement !== 'narrative' || !lineIds.has(card.id)) continue;
      const state = await states.readAtBoundary({ bookId: scope.bookId, chapterId: scope.chapterId,
        lineId: card.id, completedEventIds: card.id === scope.targetLineId ? scope.completedEventIds : undefined });
      view.context.push({ label: `叙事线状态 · ${card.title}`, content: JSON.stringify(state),
        source: { kind: 'state', id: card.id, layer: 'fact', boundary: scope.chapterId } });
    }
  }
  return view;
}

/** 显式附加资料也经过相同投影，删除或跨作品的引用会被忽略。 */
export async function resolveScopedRefs(
  db: DB, scope: ReadScope, refs: ContentRef[], view: ReadView,
): Promise<ScopedBlock[]> {
  const blocks: ScopedBlock[] = [];
  for (const ref of refs) {
    if (ref.kind === 'template') {
      blocks.push(...(await resolveContentRefs(db, scope.bookId, [ref]))
        .map(block => ({ ...block, source: { kind: 'template' as const, id: ref.id, layer: 'template' as const } })));
    } else if (ref.kind === 'card') {
      const card = view.cards.find(c => c.id === ref.id);
      if (card) blocks.push({ kind: 'card', refId: card.id,
        label: `${card.category_name} · ${card.title} [${card.source.layer}]`,
        content: card.content_md.slice(0, CONTEXT_MAX_CHARS), source: card.source });
    } else {
      const chapter = view.chapters.find(c => c.id === ref.id);
      if (chapter) blocks.push({ kind: 'chapter', label: `章节 · ${chapter.title} [${chapter.source.layer}]`,
        content: chapter.content.slice(0, CONTEXT_MAX_CHARS), source: chapter.source });
    }
  }
  return blocks;
}

export function renderReadContext(view: ReadView): string {
  const parts = view.context.map(item =>
    `### ${item.label} [${item.source.layer} · ${item.source.kind}:${item.source.id}]\n${item.content}`);
  if (view.warning) parts.unshift(view.warning);
  return parts.length ? '## 当前章节资料\n' + parts.join('\n\n') : '';
}
