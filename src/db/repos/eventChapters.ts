import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, queryOne, run, type Executor } from '../sql';
import type { EventChapterLink } from '../types';
import { requireCard } from './relations';
import { CATEGORY } from '../../lib/keys';

type ChapterRef = { id: string; book_id: string; title: string };

async function requireChapter(db: Executor, id: string): Promise<ChapterRef> {
  const row = await queryOne<ChapterRef>(
    db,
    'SELECT id, book_id, title FROM chapters WHERE id = ?',
    [id],
  );
  if (!row) {
    throw new Error('关联的章节不存在。');
  }
  return row;
}

export async function listEventChapters(
  db: Executor,
  eventId: string,
): Promise<EventChapterLink[]> {
  return queryAll<EventChapterLink>(
    db,
    `SELECT ec.event_id AS event_id, ec.chapter_id AS chapter_id,
            ch.title AS chapter_title
       FROM event_chapters ec
       JOIN chapters ch ON ch.id = ec.chapter_id
      WHERE ec.event_id = ?
      ORDER BY ch.sort ASC, ch.created_at ASC, ch.id ASC`,
    [eventId],
  );
}

export async function listEventsByChapter(
  db: Executor,
  chapterId: string,
): Promise<{ event_id: string; event_title: string; category_id: string; category_name: string }[]> {
  return queryAll(
    db,
    `SELECT ec.event_id AS event_id, i.title AS event_title,
            i.category_id AS category_id, c.name AS category_name
       FROM event_chapters ec
       JOIN lore_items i ON i.id = ec.event_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE ec.chapter_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [chapterId],
  );
}

export const getEventsByChapter = listEventsByChapter;

export type VolumeEvent = {
  eventId: string;
  title: string;
  chapters: { id: string; title: string }[];
};

/** Read-only projection of events linked to chapters belonging to a volume. */
export async function listEventsByVolume(
  db: Executor,
  volumeId: string,
): Promise<VolumeEvent[]> {
  const rows = await queryAll<{
    eventId: string; title: string; chapterId: string; chapterTitle: string;
  }>(
    db,
    `SELECT DISTINCT e.id AS eventId, e.title AS title,
            ch.id AS chapterId, ch.title AS chapterTitle, ch.sort AS chapterSort,
            ch.created_at AS chapterCreated
       FROM chapters ch
       JOIN lore_items v ON v.id = ch.volume_id AND v.book_id = ch.book_id
       JOIN lore_categories vc ON vc.id = v.category_id
       JOIN event_chapters ec ON ec.chapter_id = ch.id
       JOIN lore_items e ON e.id = ec.event_id AND e.book_id = ch.book_id
       JOIN lore_categories c ON c.id = e.category_id
      WHERE ch.volume_id = ? AND vc.key = ? AND c.key = ?
      ORDER BY chapterSort ASC, chapterCreated ASC, chapterId ASC, eventId ASC`,
    [volumeId, CATEGORY.outline_volume, CATEGORY.event],
  );
  const events = new Map<string, VolumeEvent>();
  for (const row of rows) {
    let event = events.get(row.eventId);
    if (!event) {
      event = { eventId: row.eventId, title: row.title, chapters: [] };
      events.set(row.eventId, event);
    }
    event.chapters.push({ id: row.chapterId, title: row.chapterTitle });
  }
  return [...events.values()];
}

export async function addEventChapter(
  db: DB,
  input: { eventId: string; chapterId: string },
): Promise<void> {
  await db.transaction(async tx => {
    const event = await requireCard(tx, input.eventId, 'event');
    const chapter = await requireChapter(tx, input.chapterId);
    if (event.book_id !== chapter.book_id) {
      throw new Error('不能关联不同作品的内容。');
    }
    const existing = await queryOne<{ event_id: string }>(
      tx,
      'SELECT event_id FROM event_chapters WHERE event_id = ? AND chapter_id = ?',
      [input.eventId, input.chapterId],
    );
    if (existing) {
      throw new Error('该章节已关联此事件。');
    }
    await run(tx, 'INSERT INTO event_chapters (event_id, chapter_id) VALUES (?, ?)', [
      input.eventId,
      input.chapterId,
    ]);
  });
}

export async function removeEventChapter(
  db: Executor,
  input: { eventId: string; chapterId: string },
): Promise<void> {
  await run(db, 'DELETE FROM event_chapters WHERE event_id = ? AND chapter_id = ?', [
    input.eventId,
    input.chapterId,
  ]);
}
