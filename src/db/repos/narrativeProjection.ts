import { queryAll, queryOne, type Executor } from '../sql';
import type { EventDetails } from '../types';
import {
  projectNarrativeState, type NarrativeBoundary, type NarrativeProjection, type ProjectionBeat,
} from '../../domain/narrative/projectNarrativeState';

/** Read fresh confirmation positions and chapter order on every request. */
export async function readNarrativeState(db: Executor, boundary: NarrativeBoundary): Promise<NarrativeProjection> {
  const line = await queryOne<{ initial_state: string }>(db, `
    SELECT nd.initial_state FROM narrative_details nd
    JOIN lore_items i ON i.id = nd.line_id
    JOIN lore_categories c ON c.id = i.category_id AND c.book_id = i.book_id
    WHERE nd.line_id = ? AND i.book_id = ? AND c.placement = 'narrative'
  `, [boundary.lineId, boundary.bookId]);
  if (!line) return { status: 'unknown', reason: '叙事线或初态记录不存在，或不属于此作品。' };

  const chapters = await queryAll<{ id: string }>(db,
    'SELECT id FROM chapters WHERE book_id = ? ORDER BY sort, created_at, id', [boundary.bookId]);
  type Row = {
    event_id: string; sort: number; state_before: string; state_after: string; impact: string;
    story_status: EventDetails['story_status'] | null;
    started_chapter_id: string | null; completed_chapter_id: string | null;
    valid_event: number; start_linked: number; completion_linked: number;
  };
  const rows = await queryAll<Row>(db, `
    SELECT b.event_id, b.sort, b.state_before, b.state_after, b.impact,
      d.story_status, d.started_chapter_id, d.completed_chapter_id,
      EXISTS (SELECT 1 FROM lore_items e JOIN lore_categories c
        ON c.id = e.category_id AND c.book_id = e.book_id
        WHERE e.id = b.event_id AND e.book_id = ? AND c.key = 'event') AS valid_event,
      EXISTS (SELECT 1 FROM event_chapters ec JOIN chapters ch ON ch.id = ec.chapter_id
        WHERE ec.event_id = b.event_id AND ec.chapter_id = d.started_chapter_id AND ch.book_id = ?) AS start_linked,
      EXISTS (SELECT 1 FROM event_chapters ec JOIN chapters ch ON ch.id = ec.chapter_id
        WHERE ec.event_id = b.event_id AND ec.chapter_id = d.completed_chapter_id AND ch.book_id = ?) AS completion_linked
    FROM narrative_beats b LEFT JOIN event_details d ON d.event_id = b.event_id
    WHERE b.line_id = ?
  `, [boundary.bookId, boundary.bookId, boundary.bookId, boundary.lineId]);
  if (rows.some(row => !row.valid_event)) return { status: 'unknown', reason: '节点事件引用无效，请核对。' };
  const beats: ProjectionBeat[] = rows.map(row => ({
    eventId: row.event_id, sort: row.sort, stateBefore: row.state_before,
    stateAfter: row.state_after, impact: row.impact,
    details: row.story_status ? {
      event_id: row.event_id, story_status: row.story_status,
      started_chapter_id: row.started_chapter_id, completed_chapter_id: row.completed_chapter_id,
    } : null,
    startLinked: !!row.start_linked, completionLinked: !!row.completion_linked,
  }));
  return projectNarrativeState({ boundary, chapterIds: chapters.map(ch => ch.id), initialState: line.initial_state, beats });
}
