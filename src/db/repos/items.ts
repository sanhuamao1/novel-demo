import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run } from '../sql';
import type { CategoryRow, LoreItemRow } from '../types';

/** Escape LIKE wildcards so user input is matched literally. */
function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, ch => `\\${ch}`);
}

export async function listByCategory(db: DB, categoryId: string): Promise<LoreItemRow[]> {
  return queryAll<LoreItemRow>(
    db,
    'SELECT * FROM lore_items WHERE category_id = ? ORDER BY sort ASC, created_at ASC',
    [categoryId],
  );
}

/** Title + body LIKE search scoped to a single category. */
export async function searchInCategory(
  db: DB,
  categoryId: string,
  query: string,
): Promise<LoreItemRow[]> {
  const term = query.trim();
  if (!term) {
    return listByCategory(db, categoryId);
  }
  const like = `%${escapeLike(term)}%`;
  return queryAll<LoreItemRow>(
    db,
    `SELECT * FROM lore_items
      WHERE category_id = ? AND (title LIKE ? ESCAPE '\\' OR content_md LIKE ? ESCAPE '\\')
      ORDER BY sort ASC, created_at ASC`,
    [categoryId, like, like],
  );
}

export async function getItem(db: DB, id: string): Promise<LoreItemRow | null> {
  return queryOne<LoreItemRow>(db, 'SELECT * FROM lore_items WHERE id = ?', [id]);
}

/** The single card backing a document-type category (`LIMIT 1`). */
export async function getDocumentItem(db: DB, categoryId: string): Promise<LoreItemRow | null> {
  return queryOne<LoreItemRow>(
    db,
    'SELECT * FROM lore_items WHERE category_id = ? ORDER BY sort ASC, created_at ASC LIMIT 1',
    [categoryId],
  );
}

/**
 * Document categories must always have exactly one card. If the row is missing
 * (e.g. legacy data), create it so the grid entry is never a dead end.
 */
export async function ensureDocumentItem(db: DB, category: CategoryRow): Promise<LoreItemRow> {
  const existing = await getDocumentItem(db, category.id);
  if (existing) {
    return existing;
  }
  return createItem(db, {
    bookId: category.book_id ?? '',
    categoryId: category.id,
    title: category.name,
  });
}

export async function createItem(
  db: DB,
  input: { bookId: string; categoryId: string; title?: string; content?: string },
): Promise<LoreItemRow> {
  const id = makeId();
  const ts = now();
  const sort = await nextSort(db, 'lore_items', 'category_id = ?', [input.categoryId]);
  const title = input.title?.trim() || '未命名';
  const content = input.content ?? '';
  await run(
    db,
    `INSERT INTO lore_items
       (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.bookId, input.categoryId, title, content, sort, ts, ts],
  );
  return {
    id,
    book_id: input.bookId,
    category_id: input.categoryId,
    title,
    content_md: content,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export async function renameItem(db: DB, id: string, title: string): Promise<void> {
  await run(db, 'UPDATE lore_items SET title = ?, updated_at = ? WHERE id = ?', [
    title.trim() || '未命名',
    now(),
    id,
  ]);
}

/** Copy a card as a new one appended after the others in its category. */
export async function duplicateItem(db: DB, id: string): Promise<LoreItemRow | null> {
  const source = await getItem(db, id);
  if (!source) {
    return null;
  }
  return createItem(db, {
    bookId: source.book_id,
    categoryId: source.category_id,
    title: `${source.title} 副本`,
    content: source.content_md,
  });
}

export async function deleteItem(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM lore_items WHERE id = ?', [id]);
}

/**
 * Save a card's name + body in one transaction. Renaming the "work" card also
 * updates `books.title` so the shelf and grid show the new book name. Relation
 * / ref rewriting is introduced in M3/M4.
 */
export async function saveItem(
  db: DB,
  input: { id: string; title: string; contentMd: string },
): Promise<void> {
  const title = input.title.trim() || '未命名';
  const ts = now();
  await db.transaction(async tx => {
    const res = await tx.execute(
      `SELECT i.book_id, i.title, c.builtin_key
         FROM lore_items i
         JOIN lore_categories c ON c.id = i.category_id
        WHERE i.id = ?`,
      [input.id],
    );
    const row = (res.rows?.[0] ?? null) as
      | { book_id: string; title: string; builtin_key: string | null }
      | null;

    await tx.execute(
      'UPDATE lore_items SET title = ?, content_md = ?, updated_at = ? WHERE id = ?',
      [title, input.contentMd, ts, input.id],
    );

    if (row && row.builtin_key === 'work' && row.title !== title) {
      await tx.execute('UPDATE books SET title = ?, updated_at = ? WHERE id = ?', [
        title,
        ts,
        row.book_id,
      ]);
    }
  });
}
