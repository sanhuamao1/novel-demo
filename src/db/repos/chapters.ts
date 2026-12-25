import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { countWords } from '../../lib/wordcount';
import { escapeLike, nextSort, now, queryAll, queryOne, run } from '../sql';
import { deleteMentionsForSource, pruneSourceMentions } from './mentions';
import type { ChapterRow, ChapterStatus } from '../types';
import { assertEventPositionsOrdered } from './eventDetails';

export type ChapterFilter = {
  status?: ChapterStatus | 'all';
  query?: string;
};

/** Chapter row without the potentially large `content` body. */
export type ChapterSummary = Omit<ChapterRow, 'content'>;

const SUMMARY_COLUMNS =
  'id, book_id, title, outline, status, word_count, summary, summary_at, volume_id, sort, created_at, updated_at';

export async function listChapters(db: DB, bookId: string): Promise<ChapterRow[]> {
  return queryAll<ChapterRow>(
    db,
    'SELECT * FROM chapters WHERE book_id = ? ORDER BY sort ASC, created_at ASC, id ASC',
    [bookId],
  );
}

/** List chapters without loading their full bodies (used by list screens). */
export async function listChapterSummaries(
  db: DB,
  bookId: string,
): Promise<ChapterSummary[]> {
  return queryAll<ChapterSummary>(
    db,
    `SELECT ${SUMMARY_COLUMNS} FROM chapters WHERE book_id = ? ORDER BY sort ASC, created_at ASC, id ASC`,
    [bookId],
  );
}

/** 1-based position of a chapter among the book's chapters, or null. */
export async function getChapterPosition(
  db: DB,
  bookId: string,
  chapterId: string,
): Promise<number | null> {
  const rows = await queryAll<{ id: string }>(
    db,
    'SELECT id FROM chapters WHERE book_id = ? ORDER BY sort ASC, created_at ASC, id ASC',
    [bookId],
  );
  const index = rows.findIndex(row => row.id === chapterId);
  return index >= 0 ? index + 1 : null;
}

export async function searchChapters(
  db: DB,
  bookId: string,
  filter: ChapterFilter = {},
): Promise<ChapterSummary[]> {
  const clauses = ['book_id = ?'];
  const params: (string | number)[] = [bookId];

  if (filter.status && filter.status !== 'all') {
    clauses.push('status = ?');
    params.push(filter.status);
  }

  const term = filter.query?.trim();
  if (term) {
    const like = `%${escapeLike(term)}%`;
    clauses.push(
      "(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR outline LIKE ? ESCAPE '\\')",
    );
    params.push(like, like, like);
  }

  return queryAll<ChapterSummary>(
    db,
    `SELECT ${SUMMARY_COLUMNS} FROM chapters WHERE ${clauses.join(' AND ')} ORDER BY sort ASC, created_at ASC, id ASC`,
    params,
  );
}

export async function getChapter(db: DB, id: string): Promise<ChapterRow | null> {
  return queryOne<ChapterRow>(db, 'SELECT * FROM chapters WHERE id = ?', [id]);
}

export async function createChapter(
  db: DB,
  input: {
    bookId: string;
    title?: string;
    content?: string;
    outline?: string;
    status?: ChapterStatus;
    volumeId?: string | null;
  },
): Promise<ChapterRow> {
  const id = makeId();
  const ts = now();
  const sort = await nextSort(db, 'chapters', 'book_id = ?', [input.bookId]);
  const explicitTitle = input.title?.trim();
  let title = explicitTitle;
  if (!title) {
    const rows = await queryAll<{ title: string }>(
      db,
      'SELECT title FROM chapters WHERE book_id = ?',
      [input.bookId],
    );
    let maxIndex = rows.length;
    for (const row of rows) {
      const match = /^第(\d+)章/.exec(row.title.trim());
      if (match) {
        maxIndex = Math.max(maxIndex, Number(match[1]));
      }
    }
    title = `第${maxIndex + 1}章`;
  }
  const content = input.content ?? '';
  const outline = input.outline ?? '';
  const status: ChapterStatus = input.status ?? 'draft';
  const volumeId = input.volumeId ?? null;
  const wordCount = countWords(content);
  await run(
    db,
    `INSERT INTO chapters
       (id, book_id, title, content, outline, status, word_count, summary, summary_at,
        volume_id, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)`,
    [id, input.bookId, title, content, outline, status, wordCount, volumeId, sort, ts, ts],
  );
  return {
    id,
    book_id: input.bookId,
    title,
    content,
    outline,
    status,
    word_count: wordCount,
    summary: null,
    summary_at: null,
    volume_id: volumeId,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export async function updateChapterContent(
  db: DB,
  id: string,
  content: string,
  wordCount: number,
): Promise<void> {
  await run(
    db,
    'UPDATE chapters SET content = ?, word_count = ?, updated_at = ? WHERE id = ?',
    [content, wordCount, now(), id],
  );
  await pruneSourceMentions(db, 'chapter', id, content);
}

export async function updateChapterTitle(db: DB, id: string, title: string): Promise<void> {
  await run(db, 'UPDATE chapters SET title = ?, updated_at = ? WHERE id = ?', [
    title.trim() || '未命名章节',
    now(),
    id,
  ]);
}

export async function updateChapterOutline(
  db: DB,
  id: string,
  outline: string,
): Promise<void> {
  await run(db, 'UPDATE chapters SET outline = ?, updated_at = ? WHERE id = ?', [
    outline,
    now(),
    id,
  ]);
}

export async function updateChapterStatus(
  db: DB,
  id: string,
  status: ChapterStatus,
): Promise<void> {
  await run(db, 'UPDATE chapters SET status = ?, updated_at = ? WHERE id = ?', [
    status,
    now(),
    id,
  ]);
}

export async function updateChapterSummary(
  db: DB,
  id: string,
  summary: string | null,
): Promise<void> {
  await run(
    db,
    'UPDATE chapters SET summary = ?, summary_at = ?, updated_at = ? WHERE id = ?',
    [summary, summary ? now() : null, now(), id],
  );
}

/** Copy a chapter as a new one appended to the end of the book. */
export async function duplicateChapter(db: DB, id: string): Promise<ChapterRow | null> {
  const source = await getChapter(db, id);
  if (!source) {
    return null;
  }
  return createChapter(db, {
    bookId: source.book_id,
    title: `${source.title} 副本`,
    content: source.content,
    outline: source.outline,
    status: source.status,
  });
}

export async function deleteChapter(db: DB, id: string): Promise<void> {
  await db.transaction(async tx => {
    await deleteMentionsForSource(tx, 'chapter', id);
    await run(tx, 'DELETE FROM chapters WHERE id = ?', [id]);
  });
}

/** Move a chapter into (or out of, `volumeId = null`) a volume folder. */
export async function setChapterVolume(
  db: DB,
  id: string,
  volumeId: string | null,
): Promise<void> {
  await run(db, 'UPDATE chapters SET volume_id = ?, updated_at = ? WHERE id = ?', [
    volumeId,
    now(),
    id,
  ]);
}

/**
 * Persist a drag reorder: write sequential `sort` values for the given ids in
 * one transaction. Out-of-list rows keep their existing sort but end up after
 * because incoming values are 0..n-1.
 */
export async function reorderChapters(db: DB, orderedIds: string[]): Promise<void> {
  await applyChapterReorder(db, orderedIds, []);
}

/**
 * Persist a drag reorder plus any volume moves in a single transaction.
 * Sort updates are batched into chunked `CASE` statements to cut round-trips.
 * The order must contain every chapter in the book to avoid overlapping sort values.
 */
export async function applyChapterReorder(
  db: DB,
  orderedIds: string[],
  volumeChanges: { id: string; volumeId: string | null }[],
): Promise<void> {
  const ts = now();
  const CHUNK = 300;
  await db.transaction(async tx => {
    if (new Set(orderedIds).size !== orderedIds.length) throw new Error('章节顺序包含重复记录。');
    if (new Set(volumeChanges.map(change => change.id)).size !== volumeChanges.length ||
        volumeChanges.some(change => !orderedIds.includes(change.id))) {
      throw new Error('章节移篇记录重复或不在排序列表中。');
    }
    const ids = [...new Set([...orderedIds, ...volumeChanges.map(change => change.id)])];
    let bookId: string | null = null;
    for (const id of ids) {
      const chapter = await queryOne<{ book_id: string }>(tx, 'SELECT book_id FROM chapters WHERE id = ?', [id]);
      if (!chapter || (bookId !== null && chapter.book_id !== bookId)) {
        throw new Error('章节排序包含不存在或跨作品的章节。');
      }
      bookId = chapter.book_id;
    }
    if (bookId) {
      const chapters = await queryAll<{ id: string }>(tx, 'SELECT id FROM chapters WHERE book_id = ?', [bookId]);
      if (chapters.length !== orderedIds.length) throw new Error('章节列表已变化，请刷新后重新排序。');
    }
    for (const change of volumeChanges) {
      await tx.execute('UPDATE chapters SET volume_id = ?, updated_at = ? WHERE id = ?', [
        change.volumeId,
        ts,
        change.id,
      ]);
    }
    for (let start = 0; start < orderedIds.length; start += CHUNK) {
      const chunk = orderedIds.slice(start, start + CHUNK);
      const cases = chunk.map(() => 'WHEN ? THEN ?').join(' ');
      const params: (string | number)[] = [];
      chunk.forEach((id, index) => {
        params.push(id, start + index);
      });
      params.push(...chunk);
      const placeholders = chunk.map(() => '?').join(', ');
      await tx.execute(
        `UPDATE chapters SET sort = CASE id ${cases} END WHERE id IN (${placeholders})`,
        params,
      );
    }
    if (bookId) await assertEventPositionsOrdered(tx, bookId);
  });
}
