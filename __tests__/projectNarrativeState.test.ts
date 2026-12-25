import { projectNarrativeState, type ProjectionBeat } from '../src/domain/narrative/projectNarrativeState';

const chapters = ['c1', 'c2', 'c3', 'c4'];
const boundary = { bookId: 'book', lineId: 'line', chapterId: 'c3' };
function beat(eventId: string, sort: number, start: string, end: string, before: string, after: string): ProjectionBeat {
  return { eventId, sort, stateBefore: before, stateAfter: after, impact: eventId,
    startLinked: true, completionLinked: true,
    details: { event_id: eventId, story_status: 'completed', started_chapter_id: start, completed_chapter_id: end } };
}
const a = beat('a', 1, 'c1', 'c2', '初', '乙');
const b = beat('b', 2, 'c3', 'c3', '乙', '丙');
const c = beat('c', 3, 'c3', 'c3', '丙', '丁');
const future = beat('future', 4, 'c3', 'c4', '丁', '终');
function project(beats: ProjectionBeat[], extra = {}) {
  return projectNarrativeState({ boundary, chapterIds: chapters, initialState: '初', beats, ...extra });
}

test('no events and planned or in-progress events do not change the initial state', () => {
  const planned = { ...a, details: { ...a.details!, story_status: 'not_started' as const,
    started_chapter_id: null, completed_chapter_id: null } };
  const running = { ...b, details: { ...b.details!, story_status: 'in_progress' as const, completed_chapter_id: null } };
  expect(project([])).toEqual({ status: 'known', initialState: '初', effectiveState: '初', changes: [] });
  expect(project([planned, running, future])).toMatchObject({ status: 'known', effectiveState: '初', changes: [] });
  expect(project([], { initialState: '' })).toMatchObject({ status: 'unknown' });
  expect(project([], { boundary: { ...boundary, chapterId: 'other' } })).toMatchObject({ status: 'unknown' });
});

test('cross-chapter completion and explicit same-chapter prefix', () => {
  expect(project([future, c, b, a])).toMatchObject({
    status: 'known', effectiveState: '乙', changes: [{ eventId: 'a', impact: 'a' }],
  });
  expect(project([c, a, b, future], { boundary: { ...boundary, completedEventIds: ['b', 'c'] } }))
    .toMatchObject({ status: 'known', effectiveState: '丁', changes: [
      { eventId: 'a' }, { eventId: 'b' }, { eventId: 'c' },
    ] });
  for (const ids of [['c'], ['b', 'b'], ['future'], ['a'], ['c', 'b']]) {
    expect(project([a, b, c, future], { boundary: { ...boundary, completedEventIds: ids } }))
      .toMatchObject({ status: 'conflict' });
  }
  expect(project([a], { boundary: { ...boundary, chapterId: 'c2' } })).toMatchObject({ effectiveState: '初' });
});

test('undo, reordered chapters, missing data and conflicting states stop inference', () => {
  const undone = { ...a, details: { ...a.details!, story_status: 'in_progress' as const, completed_chapter_id: null } };
  expect(project([undone, b])).toMatchObject({ status: 'known', effectiveState: '初' });
  expect(project([undone, b], { boundary: { ...boundary, completedEventIds: ['b'] } }))
    .toMatchObject({ status: 'conflict' });
  expect(project([a, b], { chapterIds: ['c3', 'c1', 'c2', 'c4'], boundary: { ...boundary, chapterId: 'c4' } }))
    .toMatchObject({ status: 'conflict' });
  expect(project([{ ...a, stateBefore: '错误' }])).toMatchObject({ status: 'conflict' });
  expect(project([{ ...a, stateAfter: '' }])).toMatchObject({ status: 'unknown' });
  expect(project([{ ...a, completionLinked: false }])).toMatchObject({ status: 'unknown' });
  expect(project([{ ...a, details: null }])).toMatchObject({ status: 'unknown' });
  expect(project([{ ...a, sort: 4 }, b], { boundary: { ...boundary, completedEventIds: ['b'] } }))
    .toMatchObject({ status: 'conflict' });
  expect(project([a, b, { ...c, sort: 2 }], { boundary: { ...boundary, completedEventIds: ['b'] } }))
    .toMatchObject({ status: 'conflict' });
});

test('recent changes are bounded and revised actual results drive continuity', () => {
  const rows = Array.from({ length: 8 }, (_, i) =>
    beat('e' + i, i, 'c1', 'c1', String(i), String(i + 1)));
  const result = project(rows, { initialState: '0' });
  expect(result).toMatchObject({ status: 'known', effectiveState: '8' });
  if (result.status === 'known') expect(result.changes.map(cg => cg.eventId)).toEqual(['e3', 'e4', 'e5', 'e6', 'e7']);
  expect(project([{ ...a, stateAfter: '实际' }, b], { boundary: { ...boundary, completedEventIds: ['b'] } }))
    .toMatchObject({ status: 'conflict' });
  expect(project([{ ...a, stateAfter: '实际' }, { ...b, stateBefore: '实际' }],
    { boundary: { ...boundary, completedEventIds: ['b'] } })).toMatchObject({ status: 'known', effectiveState: '丙' });
});
