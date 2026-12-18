import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { countWords } from '../../lib/wordcount';
import { escapeLike, nextSort, now, queryAll, queryOne, run } from '../sql';
import { deleteMentionsForSource, pruneSourceMentions } from './mentions';
import type { ChapterRow, ChapterStatus } from '../types';

export type ChapterFilter = {
  status?: ChapterStatus | 'all';
  query?: string;
};

export async function listChapters(db: DB, bookId: string): Promise<ChapterRow[]> {
  return queryAll<ChapterRow>(
    db,
    'SELECT * FROM chapters WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
  );
}

export async function searchChapters(
  db: DB,
  bookId: string,
  filter: ChapterFilter = {},
): Promise<ChapterRow[]> {
  const clauses = ['book_id = ?'];
  const params: (string | number)[] = [bookId];

  if (filter.status && filter.status !== 'all') {
    clauses.push('status = ?');
    params.push(filter.status);
  }

  const term = filter.query?.trim();
  if (term) {
    const like = `%${escapeLike(term)}%`;
    clauses.push("(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')");
    params.push(like, like);
  }

  return queryAll<ChapterRow>(
    db,
    `SELECT * FROM chapters WHERE ${clauses.join(' AND ')} ORDER BY sort ASC, created_at ASC`,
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
  await deleteMentionsForSource(db, 'chapter', id);
  await run(db, 'DELETE FROM chapters WHERE id = ?', [id]);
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
  await db.transaction(async tx => {
    for (let i = 0; i < orderedIds.length; i++) {
      await tx.execute('UPDATE chapters SET sort = ? WHERE id = ?', [i, orderedIds[i]]);
    }
  });
}
