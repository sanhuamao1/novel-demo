import type { EventDetails } from '../../db/types';

export type NarrativeBoundary = {
  bookId: string;
  chapterId: string;
  lineId: string;
  /** Explicitly confirmed completed events within this chapter, in narrative order. */
  completedEventIds?: string[];
};

export type NarrativeProjection =
  | { status: 'unknown' | 'conflict'; reason: string }
  | { status: 'known'; initialState: string; effectiveState: string; changes: { eventId: string; impact: string }[] };

export type ProjectionBeat = {
  eventId: string;
  sort: number;
  stateBefore: string;
  stateAfter: string;
  impact: string;
  details: EventDetails | null;
  startLinked: boolean;
  completionLinked: boolean;
};

/** Chapters must be supplied in the same stable order as the chapter repository. */
export function projectNarrativeState(input: {
  boundary: NarrativeBoundary;
  chapterIds: string[];
  initialState: string | null;
  beats: ProjectionBeat[];
}): NarrativeProjection {
  const { boundary, chapterIds, beats } = input;
  const chapterIndex = new Map(chapterIds.map((id, index) => [id, index]));
  const boundaryIndex = chapterIndex.get(boundary.chapterId);
  const unknown = (reason: string): NarrativeProjection => ({ status: 'unknown', reason });
  const conflict = (reason: string): NarrativeProjection => ({ status: 'conflict', reason });
  if (boundaryIndex === undefined) return unknown('章节不存在或不属于此作品。');
  const initial = input.initialState?.trim();
  if (!initial) return unknown('叙事线缺少初态。');

  const completed: { beat: ProjectionBeat; chapterIndex: number }[] = [];
  for (const beat of beats) {
    const d = beat.details;
    if (!d) return unknown('事件缺少确认记录，请核对。');
    if (d.story_status === 'not_started') {
      if (d.started_chapter_id || d.completed_chapter_id) return conflict('未发生事件含确认位置。');
      continue;
    }
    const start = d.started_chapter_id ? chapterIndex.get(d.started_chapter_id) : undefined;
    if (start === undefined || !beat.startLinked) return unknown('事件开始位置缺失或无效，请核对。');
    if (d.story_status === 'in_progress') {
      if (d.completed_chapter_id) return conflict('进行中事件含完成位置。');
      continue;
    }
    if (d.story_status !== 'completed') return conflict('事件确认状态无效。');
    const end = d.completed_chapter_id ? chapterIndex.get(d.completed_chapter_id) : undefined;
    if (end === undefined || !beat.completionLinked) return unknown('事件完成位置缺失或无效，请核对。');
    if (end < start) return conflict('事件完成位置早于开始位置。');
    if (end <= boundaryIndex) completed.push({ beat, chapterIndex: end });
  }

  const byNarration = (a: typeof completed[number], b: typeof completed[number]) =>
    a.chapterIndex - b.chapterIndex || a.beat.sort - b.beat.sort;
  completed.sort(byNarration);
  const requested = boundary.completedEventIds ?? [];
  const inChapter = completed.filter(row => row.chapterIndex === boundaryIndex);
  // A chapter-internal boundary is a confirmed prefix. Skipping a preceding
  // event would make the resulting state ambiguous.
  if (requested.length > inChapter.length ||
      requested.some((id, index) => inChapter[index].beat.eventId !== id) ||
      new Set(requested).size !== requested.length) {
    return conflict('章内边界须按顺序包含本章已确认完成事件的连续前缀。');
  }
  if (requested.length && inChapter.some((row, index) => index > 0 &&
      index <= requested.length && row.beat.sort === inChapter[index - 1].beat.sort)) {
    return conflict('本章节点顺序不唯一，请核对。');
  }
  const included = completed.filter(row => row.chapterIndex < boundaryIndex ||
    requested.includes(row.beat.eventId));
  let state = initial;
  let previousSort: number | undefined;
  const changes: { eventId: string; impact: string }[] = [];
  for (const { beat } of included) {
    if (previousSort !== undefined && beat.sort <= previousSort) {
      return conflict('章节叙述顺序与线内顺序冲突，请核对节点排序。');
    }
    const before = beat.stateBefore.trim();
    const after = beat.stateAfter.trim();
    if (!before || !after) return unknown('已完成节点缺少变化前或变化后状态，请核对。');
    if (before !== state) return conflict('节点变化前状态与上一有效状态不连续，请核对。');
    state = after;
    previousSort = beat.sort;
    changes.push({ eventId: beat.eventId, impact: beat.impact });
  }
  return { status: 'known', initialState: initial, effectiveState: state, changes: changes.slice(-5) };
}
