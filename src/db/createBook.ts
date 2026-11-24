import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../lib/id';
import {
  BOOK_SCENES,
  CATEGORY_SCENE_MAP,
  PRESET_CATEGORIES,
  SKELETONS,
  presetTemplateId,
} from './presets';
import { nextSort, now } from './sql';
import { SETTING_CURRENT_BOOK } from './repos/settings';
import type { BookStatus } from './types';

/**
 * Manual book creation (PRODUCT §4.2 / WIREFRAMES §3) in one transaction:
 *
 *   book → copy 8 preset categories → 2 document cards (work/world) →
 *   5 per-book scenes → bind category `scene_id` → bind scene skeleton
 *   templates + the "work" context card → set `currentBookId`.
 *
 * If any step fails the whole thing rolls back, so the shelf never sees a
 * half-built book.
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

    // 1. Copy preset categories, keeping a builtin_key → new-id map. Each
    //    category owns its new-card prefill template (the skeleton with the
    //    same key); scenes stay AI-only.
    const categoryIdByKey = new Map<string, string>();
    const skeletonContentByKey = new Map(SKELETONS.map(s => [s.key, s.content.trim()]));
    for (let i = 0; i < PRESET_CATEGORIES.length; i++) {
      const c = PRESET_CATEGORIES[i];
      const categoryId = makeId();
      categoryIdByKey.set(c.key, categoryId);
      const templateId = skeletonContentByKey.has(c.key) ? presetTemplateId(c.key) : null;
      await tx.execute(
        `INSERT INTO lore_categories
           (id, book_id, name, icon, placement, view, enable_relation,
            rel_forward, rel_both, rel_desc, relations_text, graph_layout_json,
            scene_id, card_template_id, is_preset, builtin_key, sort, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, 0, ?, ?, ?, '', '{}', NULL, ?, 1, ?, ?, ?, ?)`,
        [
          categoryId,
          bookId,
          c.name,
          c.placement,
          c.view,
          c.relForward,
          c.relBoth,
          c.relDesc,
          templateId,
          c.key,
          i,
          ts,
          ts,
        ],
      );
    }

    // 2. Document-type categories get one card each, prefilled from their
    //    bound skeleton (作品/世界观).
    const workCategoryId = categoryIdByKey.get('work');
    const worldCategoryId = categoryIdByKey.get('world');
    const itemIdByKey = new Map<string, string>();

    if (workCategoryId) {
      const workItemId = makeId();
      itemIdByKey.set('work', workItemId);
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [workItemId, bookId, workCategoryId, bookTitle, skeletonContentByKey.get('work') ?? '', ts, ts],
      );
    }
    if (worldCategoryId) {
      const worldItemId = makeId();
      itemIdByKey.set('world', worldItemId);
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [worldItemId, bookId, worldCategoryId, '世界观', skeletonContentByKey.get('world') ?? '', ts, ts],
      );
    }

    // 3. Copy 5 per-book scenes; bind template & context card.
    const sceneIdByKey = new Map<string, string>();
    for (let i = 0; i < BOOK_SCENES.length; i++) {
      const s = BOOK_SCENES[i];
      const sceneId = makeId();
      sceneIdByKey.set(s.key, sceneId);
      await tx.execute(
        `INSERT INTO scenes
           (id, book_id, name, icon, type, output_kind, system_prompt, switches,
            ai_config_id, is_builtin, builtin_key, sort, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, ?, '{}', NULL, 1, ?, ?, ?, ?)`,
        [sceneId, bookId, s.name, s.type, s.outputKind, s.systemPrompt, s.key, i, ts, ts],
      );

      if (s.skeletonKey) {
        const templateId = presetTemplateId(s.skeletonKey);
        await tx.execute(
          'INSERT INTO scene_templates (scene_id, template_id, sort) VALUES (?, ?, 0)',
          [sceneId, templateId],
        );
      }

      if (s.contextCardKey) {
        const cardId = itemIdByKey.get(s.contextCardKey);
        if (cardId) {
          await tx.execute(
            'INSERT INTO scene_cards (scene_id, item_id, sort) VALUES (?, ?, 0)',
            [sceneId, cardId],
          );
        }
      }
    }

    // 4. Bind each generator category to its scene.
    for (const [categoryKey, sceneKey] of Object.entries(CATEGORY_SCENE_MAP)) {
      const categoryId = categoryIdByKey.get(categoryKey);
      const sceneId = sceneIdByKey.get(sceneKey);
      if (categoryId && sceneId) {
        await tx.execute('UPDATE lore_categories SET scene_id = ? WHERE id = ?', [
          sceneId,
          categoryId,
        ]);
      }
    }

    // 5. Point the app at the new book.
    await tx.execute(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [SETTING_CURRENT_BOOK, bookId],
    );
  });

  return bookId;
}

/** Skeleton template ids used by card editing in M2/M3 — re-exported for reuse. */
export const SKELETON_TEMPLATE_IDS = SKELETONS.map(s => presetTemplateId(s.key));
