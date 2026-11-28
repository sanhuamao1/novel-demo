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
import { DEFAULT_CATEGORY_ICONS } from '../lib/categoryIcon';
import type { BookStatus } from './types';

/**
 * Manual book creation (PRODUCT §4.2 / WIREFRAMES §3) in one transaction:
 *
 *   book → copy 8 preset categories → 2 document cards (work/world) →
 *   4 per-book generator scenes (output template bound, skeleton via `@`) →
 *   bind category `scene_id` → set `currentBookId`.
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

    // 1. Copy preset categories (each gets its default icon + prefill template).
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
            card_template_id, is_preset, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, '', '{}', ?, 1, ?, ?, ?)`,
        [
          categoryId,
          bookId,
          c.name,
          DEFAULT_CATEGORY_ICONS[c.key] ?? 'file',
          c.placement,
          c.view,
          c.relForward,
          c.relBoth,
          c.relDesc,
          templateId,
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

    if (workCategoryId) {
      const workItemId = makeId();
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [workItemId, bookId, workCategoryId, bookTitle, skeletonContentByKey.get('work') ?? '', ts, ts],
      );
    }
    if (worldCategoryId) {
      const worldItemId = makeId();
      await tx.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [worldItemId, bookId, worldCategoryId, '世界观', skeletonContentByKey.get('world') ?? '', ts, ts],
      );
    }

    // 3. Copy 4 per-book generator scenes. The skeleton ref lives inside the
    //    prompt (`[[t:..]]`), so no scene_templates/scene_cards rows are written.
    const sceneIdByKey = new Map<string, string>();
    for (let i = 0; i < BOOK_SCENES.length; i++) {
      const s = BOOK_SCENES[i];
      const sceneId = makeId();
      sceneIdByKey.set(s.key, sceneId);
      const outputTemplateId = s.outputTemplateKey
        ? presetTemplateId(s.outputTemplateKey)
        : null;
      await tx.execute(
        `INSERT INTO scenes
           (id, book_id, name, icon, "group", run_mode, output_kind, system_prompt, switches,
            ai_config_id, output_template_id, scene_model_json, is_builtin,
            target_category_id, sort, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, 'text', ?, '{}', NULL, ?, '{}', 1, NULL, ?, ?, ?)`,
        [
          sceneId,
          bookId,
          s.name,
          s.group,
          s.runMode,
          s.systemPrompt,
          outputTemplateId,
          i,
          ts,
          ts,
        ],
      );
    }

    // 4. Point each generator scene at its target category.
    for (const [categoryKey, sceneKey] of Object.entries(CATEGORY_SCENE_MAP)) {
      const categoryId = categoryIdByKey.get(categoryKey);
      const sceneId = sceneIdByKey.get(sceneKey);
      if (categoryId && sceneId) {
        await tx.execute('UPDATE scenes SET target_category_id = ? WHERE id = ?', [
          categoryId,
          sceneId,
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
