import type { DB } from '@op-engineering/op-sqlite';
import { normalizeAliases, parseAliases, serializeAliases } from '../../lib/aliases';
import { makeId } from '../../lib/id';
import { rewriteRelationById } from '../../lib/relations';
import {
  escapeLike,
  nextSort,
  now,
  queryAll,
  queryOne,
  run,
  type Executor,
} from '../sql';
import { deleteMentionsForSource, pruneSourceMentions } from './mentions';
import type { CategoryRow, LoreItemRow } from '../types';

export type CascadeCounts = { relationCount: number };

async function cascadeRename(
  tx: Executor,
  input: { id: string; bookId: string; newTitle: string },
): Promise<CascadeCounts> {
  const { id, bookId, newTitle } = input;
  const ts = now();
  let relationCount = 0;

  const categories = await queryAll<{ id: string; relations_text: string }>(
    tx,
    "SELECT id, relations_text FROM lore_categories WHERE book_id = ? AND relations_text != '' AND relations_text LIKE ? ESCAPE '\\'",
    [bookId, `%#${escapeLike(id)}%`],
  );
  for (const row of categories) {
    const result = rewriteRelationById(row.relations_text, id, newTitle);
    if (result.count > 0) {
      await tx.execute(
        'UPDATE lore_categories SET relations_text = ?, updated_at = ? WHERE id = ?',
        [result.text, ts, row.id],
      );
      relationCount += result.count;
    }
  }

  return { relationCount };
}

export async function listByCategory(db: Executor, categoryId: string): Promise<LoreItemRow[]> {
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

export async function getItem(db: Executor, id: string): Promise<LoreItemRow | null> {
  return queryOne<LoreItemRow>(db, 'SELECT * FROM lore_items WHERE id = ?', [id]);
}

/** The single card backing a document-type category (`LIMIT 1`). */
export async function getDocumentItem(db: Executor, categoryId: string): Promise<LoreItemRow | null> {
  return queryOne<LoreItemRow>(
    db,
    'SELECT * FROM lore_items WHERE category_id = ? ORDER BY sort ASC, created_at ASC LIMIT 1',
    [categoryId],
  );
}

/**
 * Document categories must always have exactly one card. If the row is missing
 * (e.g. legacy data), create an empty one so the grid entry is never a dead
 * end. No skeleton body is prefilled — `card_template_id` is only used as an AI
 * generation reference. Card-type categories are not backfilled here — returns
 * `null` for them so callers never fabricate a phantom card named after the
 * category.
 */
export async function ensureDocumentItem(
  db: DB,
  category: CategoryRow,
  options?: { title?: string },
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
    title: options?.title?.trim() || category.name,
    content: '',
  });
}

export async function createItem(
  db: Executor,
  input: {
    bookId: string;
    categoryId: string;
    title?: string;
    content?: string;
    aliases?: string[];
    /** Pre-generated id (e.g. a character card referenced by a work card). */
    id?: string;
  },
): Promise<LoreItemRow> {
  const id = input.id?.trim() || makeId();
  const ts = now();
  const sort = await nextSort(db, 'lore_items', 'category_id = ?', [input.categoryId]);
  const title = input.title?.trim() || '未命名';
  const content = input.content ?? '';
  const aliases_json = serializeAliases(normalizeAliases(input.aliases ?? []));
  await run(
    db,
    `INSERT INTO lore_items
       (id, book_id, category_id, title, content_md, aliases_json, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.bookId, input.categoryId, title, content, aliases_json, sort, ts, ts],
  );
  return {
    id,
    book_id: input.bookId,
    category_id: input.categoryId,
    title,
    content_md: content,
    aliases_json,
    pinned: 0,
    sort,
    created_at: ts,
    updated_at: ts,
  };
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
    aliases: parseAliases(source.aliases_json),
  });
}

export async function deleteItem(db: DB, id: string): Promise<void> {
  await db.transaction(async tx => {
    await deleteMentionsForSource(tx, 'lore_item', id);
    await tx.execute('DELETE FROM lore_items WHERE id = ?', [id]);
  });
}

export async function renameItemCascade(
  db: DB,
  input: { id: string; bookId: string; oldTitle: string; newTitle: string },
): Promise<CascadeCounts> {
  const title = input.newTitle.trim() || '未命名';
  let counts: CascadeCounts = { relationCount: 0 };
  await db.transaction(async tx => {
    await tx.execute('UPDATE lore_items SET title = ?, updated_at = ? WHERE id = ?', [
      title,
      now(),
      input.id,
    ]);
    counts = await cascadeRename(tx, {
      id: input.id,
      bookId: input.bookId,
      newTitle: title,
    });
  });
  return counts;
}

/** Delete a card and clear mentions sourced from it; target mentions cascade. */
export async function deleteItemCascade(
  db: DB,
  input: { id: string; bookId: string },
): Promise<void> {
  await db.transaction(async tx => {
    await deleteMentionsForSource(tx, 'lore_item', input.id);
    await tx.execute('DELETE FROM lore_items WHERE id = ?', [input.id]);
  });
}

/** Save a card inside an existing transaction/executor (no nested `transaction`). */
export async function saveItemIn(
  db: Executor,
  input: {
    id: string;
    title: string;
    contentMd: string;
    aliases?: string[];
    /** Last saved title, when the caller already knows it (skips a SELECT). */
    previousTitle?: string;
  },
): Promise<CascadeCounts> {
  const title = input.title.trim() || '未命名';
  const ts = now();

  let previousTitle = input.previousTitle;
  let bookId: string | null = null;
  if (previousTitle === undefined) {
    const row = await queryOne<{ book_id: string; title: string }>(
      db,
      'SELECT book_id, title FROM lore_items WHERE id = ?',
      [input.id],
    );
    previousTitle = row?.title;
    bookId = row?.book_id ?? null;
  } else if (previousTitle !== title) {
    const row = await queryOne<{ book_id: string }>(
      db,
      'SELECT book_id FROM lore_items WHERE id = ?',
      [input.id],
    );
    bookId = row?.book_id ?? null;
  }

  if (input.aliases !== undefined) {
    const aliases_json = serializeAliases(input.aliases);
    await run(
      db,
      'UPDATE lore_items SET title = ?, content_md = ?, aliases_json = ?, updated_at = ? WHERE id = ?',
      [title, input.contentMd, aliases_json, ts, input.id],
    );
  } else {
    await run(
      db,
      'UPDATE lore_items SET title = ?, content_md = ?, updated_at = ? WHERE id = ?',
      [title, input.contentMd, ts, input.id],
    );
  }

  await pruneSourceMentions(db, 'lore_item', input.id, input.contentMd);

  if (previousTitle !== undefined && previousTitle !== title && bookId) {
    return cascadeRename(db, {
      id: input.id,
      bookId,
      newTitle: title,
    });
  }
  return { relationCount: 0 };
}

export async function saveItem(
  db: DB,
  input: {
    id: string;
    title: string;
    contentMd: string;
    aliases?: string[];
    previousTitle?: string;
  },
): Promise<CascadeCounts> {
  let counts: CascadeCounts = { relationCount: 0 };
  await db.transaction(async tx => {
    counts = await saveItemIn(tx, input);
  });
  return counts;
}
