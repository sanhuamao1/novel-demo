import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { CATEGORY } from '../../lib/keys';
import { nextSort, now, queryAll, queryOne, run, updateById, type Executor } from '../sql';
import type { CategoryRow, CategoryView } from '../types';

export type CategoryPatch = Partial<{
  name: string;
  icon: string;
  view: CategoryView;
  enable_relation: number;
  rel_forward: number;
  rel_both: number;
  rel_own: number;
  rel_desc: number;
  card_template_id: string | null;
}>;

/** Settings-grid categories only (`placement='lore'`), fixed sort order. */
export async function listLoreCategories(db: DB, bookId: string): Promise<CategoryRow[]> {
  return queryAll<CategoryRow>(
    db,
    "SELECT * FROM lore_categories WHERE book_id = ? AND placement = 'lore' ORDER BY sort ASC, created_at ASC",
    [bookId],
  );
}

/** One entry per lore single-document category, with its backing card (if any). */
export type LoreDocumentEntry = {
  categoryId: string;
  categoryName: string;
  icon: string;
  key: string | null;
  cardTemplateId: string | null;
  /** The category's single card id; null only for legacy rows (backfill on open). */
  itemId: string | null;
  title: string;
  contentMd: string;
};

/**
 * The book's lore document categories (作品 / 世界观 / 自定义文档) each paired
 * with their single card. LEFT JOIN keeps a document category visible even if its
 * card row is somehow missing; the caller backfills on open. The first card per
 * category wins (document categories should only ever hold one).
 */
export async function listLoreDocuments(
  db: DB,
  bookId: string,
): Promise<LoreDocumentEntry[]> {
  const rows = await queryAll<{
    categoryId: string;
    categoryName: string;
    icon: string;
    key: string | null;
    cardTemplateId: string | null;
    itemId: string | null;
    title: string | null;
    contentMd: string | null;
  }>(
    db,
    `SELECT c.id AS categoryId, c.name AS categoryName, c.icon AS icon, c.key AS key,
            c.card_template_id AS cardTemplateId,
            i.id AS itemId, i.title AS title, i.content_md AS contentMd
       FROM lore_categories c
       LEFT JOIN lore_items i ON i.category_id = c.id
      WHERE c.book_id = ? AND c.placement = 'lore' AND c.view = 'document'
      ORDER BY c.sort ASC, c.created_at ASC, i.sort ASC, i.created_at ASC`,
    [bookId],
  );
  const seen = new Set<string>();
  const out: LoreDocumentEntry[] = [];
  for (const row of rows) {
    if (seen.has(row.categoryId)) {
      continue;
    }
    seen.add(row.categoryId);
    out.push({
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      icon: row.icon,
      key: row.key,
      cardTemplateId: row.cardTemplateId,
      itemId: row.itemId,
      title: row.title ?? row.categoryName,
      contentMd: row.contentMd ?? '',
    });
  }
  return out;
}

/** Every category of a book (outline/event included) — reused by the outline tab. */
export async function listCategories(db: Executor, bookId: string): Promise<CategoryRow[]> {
  return queryAll<CategoryRow>(
    db,
    'SELECT * FROM lore_categories WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
  );
}

export async function getCategory(db: DB, id: string): Promise<CategoryRow | null> {
  return queryOne<CategoryRow>(db, 'SELECT * FROM lore_categories WHERE id = ?', [id]);
}

/** Find one of a book's preset categories by its stable key. */
export async function getCategoryByKey(
  db: DB,
  bookId: string,
  key: string,
): Promise<CategoryRow | null> {
  return queryOne<CategoryRow>(
    db,
    'SELECT * FROM lore_categories WHERE book_id = ? AND key = ? LIMIT 1',
    [bookId, key],
  );
}

/** The book's 篇纲 category (a chapter's volume source), located by stable key. */
export async function getVolumeCategory(
  db: DB,
  bookId: string,
): Promise<CategoryRow | null> {
  return getCategoryByKey(db, bookId, CATEGORY.outline_volume);
}

/** Card counts per category in one grouped query (avoids N+1 on the grid). */
export async function countCardsByCategory(
  db: DB,
  bookId: string,
): Promise<Record<string, number>> {
  const rows = await queryAll<{ category_id: string; count: number }>(
    db,
    'SELECT category_id, COUNT(*) AS count FROM lore_items WHERE book_id = ? GROUP BY category_id',
    [bookId],
  );
  const map: Record<string, number> = {};
  for (const row of rows) {
    map[row.category_id] = Number(row.count);
  }
  return map;
}

/**
 * Create a custom category (`placement='lore'`, never preset). A document-view
 * category gets its single card created in the same transaction.
 */
export async function createCategory(
  db: DB,
  input: {
    bookId: string;
    name: string;
    icon?: string;
    view: CategoryView;
    templateId?: string | null;
  },
): Promise<CategoryRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新分类';
  const icon = input.icon ?? '';
  const templateId = input.templateId ?? null;
  const sort = await nextSort(db, 'lore_categories', 'book_id = ?', [input.bookId]);

  await db.transaction(async tx => {
    await tx.execute(
      `INSERT INTO lore_categories
         (id, book_id, name, icon, placement, view, enable_relation,
          rel_forward, rel_both, rel_own, rel_desc, relations_text, graph_layout_json,
          card_template_id, key,
          sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'lore', ?, 0, 0, 0, 0, 0, '', '{}', ?, NULL, ?, ?, ?)`,
      [
        id,
        input.bookId,
        name,
        icon,
        input.view,
        templateId,
        sort,
        ts,
        ts,
      ],
    );
    if (input.view === 'document') {
      // No skeleton body is prefilled — the template is only an AI reference.
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', 0, ?, ?)`,
        [makeId(), input.bookId, id, name, ts, ts],
      );
    }
  });

  return {
    id,
    book_id: input.bookId,
    name,
    icon,
    placement: 'lore',
    view: input.view,
    enable_relation: 0,
    rel_forward: 0,
    rel_both: 0,
    rel_own: 0,
    rel_desc: 0,
    relations_text: '',
    graph_layout_json: '{}',
    card_template_id: templateId,
    key: null,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export async function updateCategory(
  db: DB,
  id: string,
  patch: CategoryPatch,
): Promise<void> {
  await updateById(db, 'lore_categories', id, patch);
}

/** Delete a custom category; its cards cascade (`ON DELETE CASCADE`). */
export async function deleteCategory(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM lore_categories WHERE id = ?', [id]);
}
