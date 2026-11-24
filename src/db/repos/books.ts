import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run } from '../sql';
import type { BookRow, BookStatus, BookWithStats } from '../types';

const STATUS_VALUES: BookStatus[] = ['writing', 'done', 'archived'];

export function isBookStatus(value: string): value is BookStatus {
  return (STATUS_VALUES as string[]).includes(value);
}

export async function listBooks(db: DB): Promise<BookWithStats[]> {
  return queryAll<BookWithStats>(
    db,
    `SELECT b.*,
            COALESCE(SUM(c.word_count), 0) AS word_count,
            COUNT(c.id) AS chapter_count,
            MAX(COALESCE(c.updated_at, b.updated_at)) AS last_active_at
       FROM books b
       LEFT JOIN chapters c ON c.book_id = b.id
      GROUP BY b.id
      ORDER BY b.sort ASC, b.created_at ASC`,
  );
}

export async function getBook(db: DB, id: string): Promise<BookRow | null> {
  return queryOne<BookRow>(db, 'SELECT * FROM books WHERE id = ?', [id]);
}

export async function createBook(
  db: DB,
  input: { id?: string; title: string; status?: BookStatus },
): Promise<BookRow> {
  const id = input.id ?? makeId();
  const ts = now();
  const sort = await nextSort(db, 'books', '1 = 1');
  await run(
    db,
    `INSERT INTO books (id, title, status, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, input.title.trim(), input.status ?? 'writing', sort, ts, ts],
  );
  return {
    id,
    title: input.title.trim(),
    status: input.status ?? 'writing',
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export async function renameBook(db: DB, id: string, title: string): Promise<void> {
  await run(db, 'UPDATE books SET title = ?, updated_at = ? WHERE id = ?', [
    title.trim(),
    now(),
    id,
  ]);
}

export async function updateBookStatus(db: DB, id: string, status: BookStatus): Promise<void> {
  await run(db, 'UPDATE books SET status = ?, updated_at = ? WHERE id = ?', [
    status,
    now(),
    id,
  ]);
}

/** Bump `updated_at` so the shelf's "last active" stays fresh on writes. */
export async function touchBook(db: DB, id: string): Promise<void> {
  await run(db, 'UPDATE books SET updated_at = ? WHERE id = ?', [now(), id]);
}

/** Deleting a book cascades to chapters, categories, items, scenes, sessions. */
export async function deleteBook(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM books WHERE id = ?', [id]);
}
