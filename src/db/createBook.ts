import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../lib/id';
import { PRESET_CATEGORIES } from './presets';
import { nextSort, now } from './sql';
import { SETTING_CURRENT_BOOK } from './repos/settings';
import { DEFAULT_CATEGORY_ICONS } from '../lib/categoryIcon';
import { CATEGORY } from '../lib/keys';
import type { BookStatus } from './types';

/**
 * Manual book creation in one transaction:
 *
 *   book → copy 10 preset categories (with key + card_template_id) → one empty
 *   document card per document category → set `currentBookId`.
 *
 * Card generation is derived from a category's bound template at runtime, so no
 * generator columns are written. If any step fails the whole thing rolls back,
 * so the shelf never sees a half-built book.
 */
export async function createBookWithPresets(
  db: DB,
  input: { title: string; status?: BookStatus },
): Promise<string> {
  const bookId = makeId();
  const bookTitle = input.title.trim();
  const status = input.status ?? 'writing';
  const ts = now();
  const bookSort = await nextSort(db, 'books', '1 = 1');

  await db.transaction(async tx => {
    await tx.execute(
      `INSERT INTO books (id, title, status, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [bookId, bookTitle, status, bookSort, ts, ts],
    );

    // Resolve skeleton template ids by stable key (seeded at boot).
    const templateRows = await tx.execute(
      'SELECT id, key, content FROM md_templates WHERE key IS NOT NULL',
    );
    const templateIdByKey = new Map<string, string>();
    const templateContentByKey = new Map<string, string>();
    for (const row of (templateRows.rows ?? []) as {
      id: string;
      key: string;
      content: string;
    }[]) {
      templateIdByKey.set(row.key, row.id);
      templateContentByKey.set(row.key, row.content);
    }

    // 1. Copy preset categories.
    const categoryIdByKey = new Map<string, string>();
    for (let i = 0; i < PRESET_CATEGORIES.length; i++) {
      const c = PRESET_CATEGORIES[i];
      const categoryId = makeId();
      categoryIdByKey.set(c.key, categoryId);
      const templateId = templateIdByKey.get(c.key) ?? null;
      await tx.execute(
        `INSERT INTO lore_categories
           (id, book_id, name, icon, placement, view, enable_relation,
            rel_forward, rel_both, rel_own, rel_desc, relations_text, graph_layout_json,
            card_template_id, key,
            sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, '', '{}', ?, ?, ?, ?, ?)`,
        [
          categoryId,
          bookId,
          c.name,
          DEFAULT_CATEGORY_ICONS[c.key] ?? 'file',
          c.placement,
          c.view,
          c.relForward,
          c.relBoth,
          c.relOwn,
          c.relDesc,
          templateId,
          c.key,
          i,
          ts,
          ts,
        ],
      );
    }

    // 2. Document-type categories get one card each, prefilled with the body of
    // the skeleton bound to that category (作品 = book title, others = category name).
    for (const c of PRESET_CATEGORIES) {
      if (c.view !== 'document') {
        continue;
      }
      const categoryId = categoryIdByKey.get(c.key);
      if (!categoryId) {
        continue;
      }
      const cardTitle = c.key === CATEGORY.work ? bookTitle : c.name;
      const content = templateContentByKey.get(c.key) ?? '';
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [makeId(), bookId, categoryId, cardTitle, content, ts, ts],
      );
    }

    // 3. Point the app at the new book.
    await tx.execute(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [SETTING_CURRENT_BOOK, bookId],
    );
  });

  return bookId;
}
