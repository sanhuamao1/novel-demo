import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { CATEGORY } from '../../lib/keys';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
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
  card_gen_capability: string | null;
  card_gen_preset_id: string | null;
}>;

const PATCH_COLUMNS: Record<keyof CategoryPatch, string> = {
  name: 'name',
  icon: 'icon',
  view: 'view',
  enable_relation: 'enable_relation',
  rel_forward: 'rel_forward',
  rel_both: 'rel_both',
  rel_own: 'rel_own',
  rel_desc: 'rel_desc',
  card_template_id: 'card_template_id',
  card_gen_capability: 'card_gen_capability',
  card_gen_preset_id: 'card_gen_preset_id',
};

/** Settings-grid categories only (`placement='lore'`), fixed sort order. */
export async function listLoreCategories(db: DB, bookId: string): Promise<CategoryRow[]> {
  return queryAll<CategoryRow>(
    db,
    "SELECT * FROM lore_categories WHERE book_id = ? AND placement = 'lore' ORDER BY sort ASC, created_at ASC",
    [bookId],
  );
}

/** Every category of a book (outline/event included) — reused by the outline tab. */
export async function listCategories(db: DB, bookId: string): Promise<CategoryRow[]> {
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
    generatorCapability?: string | null;
    generatorPresetId?: string | null;
  },
): Promise<CategoryRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新分类';
  const icon = input.icon ?? '';
  const templateId = input.templateId ?? null;
  const generatorCapability = input.generatorCapability ?? null;
  const generatorPresetId = input.generatorPresetId ?? null;
  const sort = await nextSort(db, 'lore_categories', 'book_id = ?', [input.bookId]);

  const initialContent = templateId
    ? ((await queryOne<{ content: string }>(
        db,
        "SELECT content FROM md_templates WHERE id = ? AND kind = 'skeleton'",
        [templateId],
      ))?.content.trim() ?? '')
    : '';

  await db.transaction(async tx => {
    await tx.execute(
      `INSERT INTO lore_categories
         (id, book_id, name, icon, placement, view, enable_relation,
          rel_forward, rel_both, rel_own, rel_desc, relations_text, graph_layout_json,
          card_template_id, card_gen_capability, card_gen_preset_id, key,
          sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'lore', ?, 0, 0, 0, 0, 0, '', '{}', ?, ?, ?, NULL, ?, ?, ?)`,
      [
        id,
        input.bookId,
        name,
        icon,
        input.view,
        templateId,
        generatorCapability,
        generatorPresetId,
        sort,
        ts,
        ts,
      ],
    );
    if (input.view === 'document') {
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [makeId(), input.bookId, id, name, initialContent, ts, ts],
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
    card_gen_capability: generatorCapability,
    card_gen_preset_id: generatorPresetId,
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
  const sets: string[] = [];
  const params: Scalar[] = [];
  for (const key of Object.keys(patch) as (keyof CategoryPatch)[]) {
    const value = patch[key];
    if (value === undefined) {
      continue;
    }
    sets.push(`${PATCH_COLUMNS[key]} = ?`);
    params.push(value);
  }
  if (sets.length === 0) {
    return;
  }
  sets.push('updated_at = ?');
  params.push(now(), id);
  await run(db, `UPDATE lore_categories SET ${sets.join(', ')} WHERE id = ?`, params);
}

/** Delete a custom category; its cards cascade (`ON DELETE CASCADE`). */
export async function deleteCategory(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM lore_categories WHERE id = ?', [id]);
}
