import type { DB, Transaction } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { demoteRefs, rewriteName } from '../../lib/refs';
import { rewriteRelationName } from '../../lib/relations';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
import type { CategoryRow, LoreItemRow } from '../types';

export type CascadeCounts = { refCount: number; relationCount: number };

async function txAll<T>(
  tx: Transaction,
  sql: string,
  params: Scalar[] = [],
): Promise<T[]> {
  const res = await tx.execute(sql, params);
  return (res.rows ?? []) as unknown as T[];
}

async function txOne<T>(
  tx: Transaction,
  sql: string,
  params: Scalar[] = [],
): Promise<T | null> {
  const rows = await txAll<T>(tx, sql, params);
  return rows[0] ?? null;
}

function refLike(id: string): string {
  return `%[[c:${id}|%`;
}

async function cascadeRename(
  tx: Transaction,
  input: { id: string; bookId: string; oldTitle: string; newTitle: string },
): Promise<CascadeCounts> {
  const { id, bookId, oldTitle, newTitle } = input;
  const ts = now();
  const like = refLike(id);
  let refCount = 0;
  let relationCount = 0;

  const items = await txAll<{ id: string; content_md: string }>(
    tx,
    "SELECT id, content_md FROM lore_items WHERE book_id = ? AND content_md LIKE ? ESCAPE '\\'",
    [bookId, like],
  );
  for (const row of items) {
    const result = rewriteName(row.content_md, id, newTitle);
    if (result.count > 0) {
      await tx.execute('UPDATE lore_items SET content_md = ?, updated_at = ? WHERE id = ?', [
        result.md,
        ts,
        row.id,
      ]);
      refCount += result.count;
    }
  }

  const templates = await txAll<{ id: string; content: string }>(
    tx,
    "SELECT id, content FROM md_templates WHERE content LIKE ? ESCAPE '\\'",
    [like],
  );
  for (const row of templates) {
    const result = rewriteName(row.content, id, newTitle);
    if (result.count > 0) {
      await tx.execute('UPDATE md_templates SET content = ?, updated_at = ? WHERE id = ?', [
        result.md,
        ts,
        row.id,
      ]);
      refCount += result.count;
    }
  }

  const categories = await txAll<{ id: string; relations_text: string }>(
    tx,
    "SELECT id, relations_text FROM lore_categories WHERE book_id = ? AND relations_text != ''",
    [bookId],
  );
  for (const row of categories) {
    const result = rewriteRelationName(row.relations_text, oldTitle, newTitle);
    if (result.count > 0) {
      await tx.execute(
        'UPDATE lore_categories SET relations_text = ?, updated_at = ? WHERE id = ?',
        [result.text, ts, row.id],
      );
      relationCount += result.count;
    }
  }

  return { refCount, relationCount };
}

/** Escape LIKE wildcards so user input is matched literally. */
function escapeLike(input: string): string {
  return input.replace(/[%_\\]/g, ch => `\\${ch}`);
}

export async function listByCategory(db: DB, categoryId: string): Promise<LoreItemRow[]> {
  return queryAll<LoreItemRow>(
    db,
    'SELECT * FROM lore_items WHERE category_id = ? ORDER BY pinned DESC, sort ASC, created_at ASC',
    [categoryId],
  );
}

/** Pin / unpin a card within its category (pinned cards sort to the top). */
export async function setPinned(db: DB, id: string, value: number): Promise<void> {
  await run(db, 'UPDATE lore_items SET pinned = ?, updated_at = ? WHERE id = ?', [
    value ? 1 : 0,
    now(),
    id,
  ]);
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
      ORDER BY pinned DESC, sort ASC, created_at ASC`,
    [categoryId, like, like],
  );
}

export async function searchByBook(
  db: DB,
  bookId: string,
  query: string,
): Promise<LoreItemRow[]> {
  const term = query.trim();
  if (!term) {
    return queryAll<LoreItemRow>(
      db,
      'SELECT * FROM lore_items WHERE book_id = ? ORDER BY category_id ASC, sort ASC, created_at ASC',
      [bookId],
    );
  }
  const like = `%${escapeLike(term)}%`;
  return queryAll<LoreItemRow>(
    db,
    `SELECT * FROM lore_items
      WHERE book_id = ? AND (title LIKE ? ESCAPE '\\' OR content_md LIKE ? ESCAPE '\\')
      ORDER BY updated_at DESC`,
    [bookId, like, like],
  );
}

/**
 * Body prefill for a brand-new card, sourced purely from the category's own
 * `card_template_id` (managed in the category editor). It is intentionally
 * decoupled from AI scenes — scenes only drive generation, not new-card bodies.
 * Returns '' when no template is bound.
 */
export async function prefillTemplateForCategory(db: DB, categoryId: string): Promise<string> {
  const row = await queryOne<{ content: string }>(
    db,
    `SELECT t.content AS content
       FROM lore_categories c
       JOIN md_templates t ON t.id = c.card_template_id AND t.kind = 'skeleton'
      WHERE c.id = ?
      LIMIT 1`,
    [categoryId],
  );
  return row?.content.trim() ?? '';
}

export async function listItemTitles(
  db: DB,
  bookId: string,
): Promise<{ id: string; title: string }[]> {
  return queryAll<{ id: string; title: string }>(
    db,
    'SELECT id, title FROM lore_items WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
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
 * (e.g. legacy data), create it so the grid entry is never a dead end. Card-type
 * categories are not backfilled here — returns `null` for them so callers never
 * fabricate a phantom card named after the category.
 */
export async function ensureDocumentItem(
  db: DB,
  category: CategoryRow,
): Promise<LoreItemRow | null> {
  if (category.view !== 'document') {
    return null;
  }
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
    pinned: 0,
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

export async function renameItemCascade(
  db: DB,
  input: { id: string; bookId: string; oldTitle: string; newTitle: string },
): Promise<CascadeCounts> {
  const title = input.newTitle.trim() || '未命名';
  let counts: CascadeCounts = { refCount: 0, relationCount: 0 };
  await db.transaction(async tx => {
    await tx.execute('UPDATE lore_items SET title = ?, updated_at = ? WHERE id = ?', [
      title,
      now(),
      input.id,
    ]);
    counts = await cascadeRename(tx, {
      id: input.id,
      bookId: input.bookId,
      oldTitle: input.oldTitle,
      newTitle: title,
    });
  });
  return counts;
}

export async function deleteItemCascade(
  db: DB,
  input: { id: string; bookId: string },
): Promise<{ affected: number }> {
  let affected = 0;
  await db.transaction(async tx => {
    const row = await txOne<{ title: string }>(
      tx,
      'SELECT title FROM lore_items WHERE id = ?',
      [input.id],
    );
    if (!row) {
      return;
    }
    const like = refLike(input.id);
    const ts = now();

    const items = await txAll<{ id: string; content_md: string }>(
      tx,
      "SELECT id, content_md FROM lore_items WHERE book_id = ? AND id <> ? AND content_md LIKE ? ESCAPE '\\'",
      [input.bookId, input.id, like],
    );
    for (const item of items) {
      const result = demoteRefs(item.content_md, input.id, row.title);
      if (result.count > 0) {
        await tx.execute('UPDATE lore_items SET content_md = ?, updated_at = ? WHERE id = ?', [
          result.md,
          ts,
          item.id,
        ]);
        affected += result.count;
      }
    }

    const templates = await txAll<{ id: string; content: string }>(
      tx,
      "SELECT id, content FROM md_templates WHERE content LIKE ? ESCAPE '\\'",
      [like],
    );
    for (const template of templates) {
      const result = demoteRefs(template.content, input.id, row.title);
      if (result.count > 0) {
        await tx.execute('UPDATE md_templates SET content = ?, updated_at = ? WHERE id = ?', [
          result.md,
          ts,
          template.id,
        ]);
        affected += result.count;
      }
    }

    await tx.execute('DELETE FROM lore_items WHERE id = ?', [input.id]);
  });
  return { affected };
}

export async function saveItem(
  db: DB,
  input: { id: string; title: string; contentMd: string },
): Promise<CascadeCounts> {
  const title = input.title.trim() || '未命名';
  const ts = now();
  let counts: CascadeCounts = { refCount: 0, relationCount: 0 };
  await db.transaction(async tx => {
    const res = await tx.execute(
      'SELECT book_id, title FROM lore_items WHERE id = ?',
      [input.id],
    );
    const row = (res.rows?.[0] ?? null) as
      | { book_id: string; title: string }
      | null;

    await tx.execute(
      'UPDATE lore_items SET title = ?, content_md = ?, updated_at = ? WHERE id = ?',
      [title, input.contentMd, ts, input.id],
    );

    if (row && row.title !== title) {
      counts = await cascadeRename(tx, {
        id: input.id,
        bookId: row.book_id,
        oldTitle: row.title,
        newTitle: title,
      });
    }

  });
  return counts;
}
