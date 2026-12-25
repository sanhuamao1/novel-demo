import type { ContentRef } from '../../../lib/contentRefs';
import type { NarrativeBoundary, NarrativeProjection } from '../../../domain/narrative/projectNarrativeState';

export type ReadMode = 'planning' | 'writing' | 'global';

/** 范围由应用和作者选择，工具参数不能扩大范围。 */
export type ReadScope = {
  mode: ReadMode;
  bookId: string | null;
  chapterId?: string;
  stageKey?: string;
  targetLineId?: string;
  completedEventIds?: string[];
  planEventIds?: string[];
  excludedEventIds?: string[];
  viewpoint?: string;
  selectedCardIds: string[];
  selectedChapterIds: string[];
};

export type SourceLayer = 'fact' | 'reference' | 'plan' | 'draft' | 'template';
export type SourceInfo = {
  kind: 'card' | 'chapter' | 'continuity' | 'event_plan' | 'state' | 'template' | 'memory';
  id: string;
  layer: SourceLayer;
  boundary?: string;
};

export function createReadScope(input: {
  mode?: ReadMode;
  bookId: string | null;
  chapterId?: string;
  stageKey?: string | null;
  targetLineId?: string;
  completedEventIds?: string[];
  planEventIds?: string[];
  excludedEventIds?: string[];
  viewpoint?: string;
}, refs: ContentRef[] = []): ReadScope {
  const ids = (kind: 'card' | 'chapter') => [...new Set(refs
    .filter(ref => ref.kind === kind && ref.id !== 'current')
    .map(ref => ref.id))].sort();
  return {
    mode: input.mode ?? 'planning',
    bookId: input.bookId,
    ...(input.chapterId ? { chapterId: input.chapterId } : {}),
    ...(input.stageKey ? { stageKey: input.stageKey } : {}),
    ...(input.targetLineId ? { targetLineId: input.targetLineId } : {}),
    ...(input.completedEventIds ? { completedEventIds: [...input.completedEventIds] } : {}),
    ...(input.planEventIds ? { planEventIds: [...input.planEventIds] } : {}),
    ...(input.excludedEventIds ? { excludedEventIds: [...input.excludedEventIds] } : {}),
    ...(input.viewpoint ? { viewpoint: input.viewpoint } : {}),
    selectedCardIds: ids('card'),
    selectedChapterIds: ids('chapter'),
  };
}

/** 范围变化时废弃旧快照与历史。使用完整值避免哈希碰撞。 */
export function scopeKey(scope: ReadScope): string {
  return JSON.stringify(scope);
}

export function scopeDescription(scope: ReadScope): string {
  const mode = { planning: '规划', writing: '写作', global: '全局编辑' }[scope.mode];
  return `资料范围：${mode}；作品 ${scope.bookId ?? '未绑定'}；章节 ${scope.chapterId ?? '未指定'}；` +
    `阶段 ${scope.stageKey ?? '未指定'}；目标线 ${scope.targetLineId ?? '未指定'}；视角 ${scope.viewpoint ?? '未指定'}。\n` +
    '资料标注事实、未核实设定、计划或草稿。章节关联不能证明事件已经发生。未确认的叙事状态为未知。';
}

/** 经作品、章节与确认位置验证的状态读取契约。 */
export interface NarrativeStateReader {
  readAtBoundary(input: NarrativeBoundary): Promise<NarrativeProjection>;
}
