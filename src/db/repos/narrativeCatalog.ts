import { queryAll, type Executor } from '../sql';
import type { StoryStatus } from '../types';

export type NarrativeCardOption = { id: string; title: string; category: string; key: string | null; placement: string };
export async function listNarrativeBeatCounts(db: Executor, bookId: string): Promise<{ line_id: string; count: number }[]> {
  return queryAll(db, `SELECT b.line_id, COUNT(*) AS count FROM narrative_beats b
    JOIN lore_items i ON i.id = b.line_id WHERE i.book_id = ? GROUP BY b.line_id`, [bookId]);
}
export async function listNarrativeCardOptions(db: Executor, bookId: string): Promise<NarrativeCardOption[]> {
  return queryAll(db, `SELECT i.id, i.title, c.name AS category, c.key, c.placement
    FROM lore_items i JOIN lore_categories c ON c.id = i.category_id AND c.book_id = i.book_id
    WHERE i.book_id = ? ORDER BY c.sort, i.sort, i.created_at, i.id`, [bookId]);
}
export type ChapterEventOption = { id: string; title: string; status: StoryStatus; linked: number; chapter_count: number };
export async function listChapterEventOptions(db: Executor, bookId: string, chapterId: string): Promise<ChapterEventOption[]> {
  return queryAll(db, `SELECT i.id, i.title, d.story_status AS status,
    EXISTS(SELECT 1 FROM event_chapters ec WHERE ec.event_id = i.id AND ec.chapter_id = ?) AS linked,
    (SELECT COUNT(*) FROM event_chapters ec WHERE ec.event_id = i.id) AS chapter_count
    FROM lore_items i JOIN lore_categories c ON c.id = i.category_id
    JOIN event_details d ON d.event_id = i.id
    WHERE i.book_id = ? AND c.key = 'event' ORDER BY i.sort, i.created_at, i.id`, [chapterId, bookId]);
}

export async function listCompletedLineEvents(db: Executor, bookId: string, lineId: string, chapterId: string):
  Promise<{ id: string; title: string }[]> {
  return queryAll(db, `SELECT b.event_id AS id, i.title FROM narrative_beats b
    JOIN lore_items i ON i.id = b.event_id AND i.book_id = ?
    JOIN lore_items l ON l.id = b.line_id AND l.book_id = i.book_id
    JOIN event_details d ON d.event_id = b.event_id AND d.story_status = 'completed'
    JOIN event_chapters ec ON ec.event_id = b.event_id AND ec.chapter_id = d.completed_chapter_id
    WHERE b.line_id = ? AND d.completed_chapter_id = ?
    ORDER BY b.sort, b.created_at, b.id`, [bookId, lineId, chapterId]);
}

export async function listChapterNarrativeLines(db: Executor, bookId: string, chapterId: string):
  Promise<{ id: string; title: string }[]> {
  return queryAll(db, `SELECT DISTINCT l.id, l.title FROM event_chapters ec
    JOIN narrative_beats b ON b.event_id = ec.event_id
    JOIN lore_items l ON l.id = b.line_id AND l.book_id = ?
    JOIN lore_items e ON e.id = ec.event_id AND e.book_id = l.book_id
    WHERE ec.chapter_id = ? ORDER BY l.title, l.id`, [bookId, chapterId]);
}
