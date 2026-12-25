import type { DB } from '@op-engineering/op-sqlite';
import { now, queryOne, run, type Executor } from '../sql';
import { makeId } from '../../lib/id';
import type { EventDetails } from '../types';
import { requireCard } from './relations';
import { transitionEventProgress, type EventProgressAction } from '../../domain/narrative/eventProgress';

export async function getEventDetails(db: Executor, eventId: string): Promise<EventDetails | null> {
  return queryOne(db, 'SELECT * FROM event_details WHERE event_id = ?', [eventId]);
}

async function requireDetails(db: Executor, eventId: string): Promise<EventDetails> {
  await requireCard(db, eventId, 'event');
  const details = await getEventDetails(db, eventId);
  if (!details) throw new Error('事件进度记录不存在。');
  return details;
}

async function requireLinkedChapter(db: Executor, eventId: string, chapterId: string) {
  const link = await queryOne(db, `SELECT ch.id FROM event_chapters ec
    JOIN chapters ch ON ch.id = ec.chapter_id
    JOIN lore_items i ON i.id = ec.event_id AND i.book_id = ch.book_id
    WHERE ec.event_id = ? AND ec.chapter_id = ?`, [eventId, chapterId]);
  if (!link) throw new Error('请先将同作品的章节关联到事件。');
}

/** Also called after chapter reorder, within its transaction. */
export async function assertEventPositionsOrdered(db: Executor, bookId: string): Promise<void> {
  const invalid = await queryOne(db, `SELECT d.event_id FROM event_details d
    JOIN lore_items i ON i.id = d.event_id
    JOIN chapters a ON a.id = d.started_chapter_id
    JOIN chapters b ON b.id = d.completed_chapter_id
    WHERE i.book_id = ? AND (a.sort, a.created_at, a.id) > (b.sort, b.created_at, b.id)
    LIMIT 1`, [bookId]);
  if (invalid) throw new Error('章节顺序会使事件的完成位置早于开始位置。');
}

export type BeatResultRevision = { beatId: string; stateAfter: string };

async function applyProgress(
  db: DB, eventId: string, action: EventProgressAction, revisions: BeatResultRevision[] = [],
): Promise<void> {
  await db.transaction(async tx => {
    const d = await requireDetails(tx, eventId);
    if ('chapterId' in action) await requireLinkedChapter(tx, eventId, action.chapterId);
    const next = transitionEventProgress(d, action);
    if (next.story_status === 'completed') {
      const ordered = await queryOne(tx, `SELECT a.id FROM chapters a JOIN chapters b ON a.book_id = b.book_id
        WHERE a.id = ? AND b.id = ? AND (a.sort, a.created_at, a.id) <= (b.sort, b.created_at, b.id)`,
      [next.started_chapter_id, next.completed_chapter_id]);
      if (!ordered) throw new Error('完成章节不能早于开始章节。');
    }
    if (next !== d) {
      await run(tx, `UPDATE event_details SET story_status = ?, started_chapter_id = ?,
        completed_chapter_id = ? WHERE event_id = ?`,
      [next.story_status, next.started_chapter_id, next.completed_chapter_id, eventId]);
    }
    if (new Set(revisions.map(r => r.beatId)).size !== revisions.length) {
      throw new Error('节点修订包含重复记录。');
    }
    for (const revision of revisions) {
      const beat = await queryOne<{ state_after: string }>(tx,
        'SELECT state_after FROM narrative_beats WHERE id = ? AND event_id = ?', [revision.beatId, eventId]);
      if (!beat) throw new Error('修订节点不属于此事件。');
      const stateAfter = revision.stateAfter.trim();
      if (beat.state_after === stateAfter) continue;
      const ts = now();
      await run(tx, `INSERT INTO narrative_beat_revisions
        (id, beat_id, previous_state_after, state_after, created_at) VALUES (?, ?, ?, ?, ?)`,
      [makeId(), revision.beatId, beat.state_after, stateAfter, ts]);
      await run(tx, 'UPDATE narrative_beats SET state_after = ?, updated_at = ? WHERE id = ?',
        [stateAfter, ts, revision.beatId]);
    }
  });
}

/** Repeating the same confirmation is safe. */
export function confirmEventStarted(db: DB, eventId: string, chapterId: string): Promise<void> {
  return applyProgress(db, eventId, { type: 'start', chapterId });
}

export function confirmEventCompleted(
  db: DB, eventId: string, chapterId: string, revisions: BeatResultRevision[] = [],
): Promise<void> {
  return applyProgress(db, eventId, { type: 'complete', chapterId }, revisions);
}

/** Undo completion, preserving the confirmed start. */
export function undoEventCompleted(db: DB, eventId: string): Promise<void> {
  return applyProgress(db, eventId, { type: 'undo_complete' });
}

/** Undo start and any completion. Planned chapter links remain. */
export function undoEventStarted(db: DB, eventId: string): Promise<void> {
  return applyProgress(db, eventId, { type: 'undo_start' });
}
