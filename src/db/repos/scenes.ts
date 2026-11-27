import type { DB, Transaction } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { canEditSceneField, type SceneEditableField } from '../../lib/sceneModel';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
import type { LoreItemRow, MdTemplateRow, SceneRow } from '../types';

export { canEditSceneField, type SceneEditableField };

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

/** Per-book scenes for the category picker (kept for compatibility). */
export async function listBookScenes(db: DB, bookId: string): Promise<SceneRow[]> {
  return queryAll<SceneRow>(
    db,
    'SELECT * FROM scenes WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
  );
}

/** All scenes available to a book: its own first, then global scenes. */
export async function listAllScenes(db: DB, bookId: string): Promise<SceneRow[]> {
  return queryAll<SceneRow>(
    db,
    `SELECT * FROM scenes
      WHERE book_id = ? OR book_id IS NULL
      ORDER BY CASE WHEN book_id = ? THEN 0 ELSE 1 END, sort ASC, created_at ASC`,
    [bookId, bookId],
  );
}

/**
 * Menu scenes shown in the editor's native selection menu. Must include global
 * scenes (`book_id IS NULL`, e.g. the built-in polish scene) alongside the
 * book's own menu scenes.
 */
export async function listMenuScenes(db: DB, bookId: string): Promise<SceneRow[]> {
  return queryAll<SceneRow>(
    db,
    `SELECT * FROM scenes
      WHERE type = 'menu' AND (book_id = ? OR book_id IS NULL)
      ORDER BY sort ASC, created_at ASC`,
    [bookId],
  );
}

export async function getScene(db: DB, id: string): Promise<SceneRow | null> {
  return queryOne<SceneRow>(db, 'SELECT * FROM scenes WHERE id = ?', [id]);
}

/** Scenes of a type: a book's own scenes when `bookId` is set, else globals. */
export async function listByType(
  db: DB,
  bookId: string | null,
  type: SceneRow['type'],
): Promise<SceneRow[]> {
  if (bookId) {
    return queryAll<SceneRow>(
      db,
      'SELECT * FROM scenes WHERE book_id = ? AND type = ? ORDER BY sort ASC, created_at ASC',
      [bookId, type],
    );
  }
  return queryAll<SceneRow>(
    db,
    'SELECT * FROM scenes WHERE book_id IS NULL AND type = ? ORDER BY sort ASC, created_at ASC',
    [type],
  );
}

export async function countScenesForBook(db: DB, bookId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    db,
    'SELECT COUNT(*) AS n FROM scenes WHERE book_id = ? OR book_id IS NULL',
    [bookId],
  );
  return Number(row?.n ?? 0);
}

/**
 * Number of categories in this book bound to each scene. Used by the scene
 * list's usage counter (`0` is hidden by the UI).
 */
export async function listUsageCounts(
  db: DB,
  bookId: string,
): Promise<Record<string, number>> {
  const rows = await queryAll<{ scene_id: string; n: number }>(
    db,
    `SELECT scene_id, COUNT(*) AS n
       FROM lore_categories
      WHERE book_id = ? AND scene_id IS NOT NULL
      GROUP BY scene_id`,
    [bookId],
  );
  const out: Record<string, number> = {};
  for (const row of rows) {
    out[row.scene_id] = Number(row.n);
  }
  return out;
}

export async function updateSystemPrompt(db: DB, id: string, prompt: string): Promise<void> {
  await run(db, 'UPDATE scenes SET system_prompt = ?, updated_at = ? WHERE id = ?', [
    prompt,
    now(),
    id,
  ]);
}

export type CreateSceneInput = {
  bookId: string;
  name: string;
  icon?: string;
  type?: SceneRow['type'];
  outputTemplateId?: string | null;
  systemPrompt?: string;
  sceneModelJson?: string;
};

export async function createScene(db: DB, input: CreateSceneInput): Promise<SceneRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新场景';
  const icon = input.icon ?? '';
  const type = input.type ?? 'chat';
  const outputTemplateId = input.outputTemplateId ?? null;
  const systemPrompt = input.systemPrompt ?? '';
  const sceneModelJson = input.sceneModelJson?.trim() ? input.sceneModelJson : '{}';
  const sort = await nextSort(db, 'scenes', 'book_id = ?', [input.bookId]);

  await run(
    db,
    `INSERT INTO scenes
       (id, book_id, name, icon, type, output_kind, system_prompt, switches,
        ai_config_id, output_template_id, scene_model_json, is_builtin, builtin_key,
        sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'text', ?, '{}', NULL, ?, ?, 0, NULL, ?, ?, ?)`,
    [
      id,
      input.bookId,
      name,
      icon,
      type,
      systemPrompt,
      outputTemplateId,
      sceneModelJson,
      sort,
      ts,
      ts,
    ],
  );

  return {
    id,
    book_id: input.bookId,
    name,
    icon,
    type,
    output_kind: 'text',
    system_prompt: systemPrompt,
    switches: '{}',
    ai_config_id: null,
    output_template_id: outputTemplateId,
    scene_model_json: sceneModelJson,
    is_builtin: 0,
    builtin_key: null,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export type ScenePatch = Partial<{
  name: string;
  icon: string;
  system_prompt: string;
  output_template_id: string | null;
  scene_model_json: string;
}>;

const PATCH_COLUMNS: Record<keyof ScenePatch, string> = {
  name: 'name',
  icon: 'icon',
  system_prompt: 'system_prompt',
  output_template_id: 'output_template_id',
  scene_model_json: 'scene_model_json',
};

const FIELD_BY_PATCH: Record<keyof ScenePatch, SceneEditableField> = {
  name: 'name',
  icon: 'icon',
  system_prompt: 'system_prompt',
  output_template_id: 'output_template_id',
  scene_model_json: 'scene_model_json',
};

/**
 * Patch a scene. Built-in scenes only accept `system_prompt` and
 * `scene_model_json`; other fields are ignored at the repository layer (not
 * just hidden in the UI).
 */
export async function updateScene(
  db: DB,
  id: string,
  patch: ScenePatch,
): Promise<boolean> {
  const scene = await getScene(db, id);
  if (!scene) {
    return false;
  }
  const sets: string[] = [];
  const params: Scalar[] = [];
  for (const key of Object.keys(patch) as (keyof ScenePatch)[]) {
    const value = patch[key];
    if (value === undefined || !canEditSceneField(scene, FIELD_BY_PATCH[key])) {
      continue;
    }
    sets.push(`${PATCH_COLUMNS[key]} = ?`);
    params.push(value);
  }
  if (sets.length === 0) {
    return true;
  }
  sets.push('updated_at = ?');
  params.push(now(), id);
  await run(db, `UPDATE scenes SET ${sets.join(', ')} WHERE id = ?`, params);
  return true;
}

/** Delete a custom scene; built-in scenes are never removable. */
export async function deleteScene(db: DB, id: string): Promise<boolean> {
  const scene = await getScene(db, id);
  if (!scene || scene.is_builtin === 1) {
    return false;
  }
  await run(db, 'DELETE FROM scenes WHERE id = ?', [id]);
  return true;
}

/**
 * "配置" Tab: menu usage is a multi-select. Selected scenes become `menu`;
 * deselected scenes that were menu fall back to `chat`. Selecting a scene
 * clears any category bindings elsewhere (one usage per scene).
 */
export async function setUsageMenu(
  db: DB,
  bookId: string,
  sceneIds: string[],
): Promise<void> {
  const selected = new Set(sceneIds);
  const ts = now();
  await db.transaction(async tx => {
    const rows = await txAll<{ id: string; type: string }>(
      tx,
      'SELECT id, type FROM scenes WHERE book_id = ? OR book_id IS NULL',
      [bookId],
    );
    for (const row of rows) {
      if (selected.has(row.id) && row.type !== 'menu') {
        await tx.execute('UPDATE scenes SET type = ?, updated_at = ? WHERE id = ?', [
          'menu',
          ts,
          row.id,
        ]);
      } else if (!selected.has(row.id) && row.type === 'menu') {
        await tx.execute('UPDATE scenes SET type = ?, updated_at = ? WHERE id = ?', [
          'chat',
          ts,
          row.id,
        ]);
      }
    }
    if (selected.size > 0) {
      const ids = [...selected];
      await tx.execute(
        `UPDATE lore_categories
            SET scene_id = NULL, updated_at = ?
          WHERE scene_id IN (${ids.map(() => '?').join(', ')})`,
        [ts, ...ids],
      );
    }
  });
}

/**
 * "配置" Tab: bind one category to a generator scene. Setting a scene clears
 * its menu/book-idea role because `type` is single-valued this milestone.
 */
export async function setCategoryScene(
  db: DB,
  categoryId: string,
  sceneId: string | null,
): Promise<void> {
  const ts = now();
  await db.transaction(async tx => {
    const current = await txOne<{ scene_id: string | null }>(
      tx,
      'SELECT scene_id FROM lore_categories WHERE id = ?',
      [categoryId],
    );
    await tx.execute(
      'UPDATE lore_categories SET scene_id = ?, updated_at = ? WHERE id = ?',
      [sceneId, ts, categoryId],
    );

    if (sceneId) {
      await tx.execute('UPDATE scenes SET type = ?, updated_at = ? WHERE id = ?', [
        'card_gen',
        ts,
        sceneId,
      ]);
    }

    const previous = current?.scene_id ?? null;
    if (previous && previous !== sceneId) {
      const count = await txOne<{ n: number }>(
        tx,
        'SELECT COUNT(*) AS n FROM lore_categories WHERE scene_id = ?',
        [previous],
      );
      if (Number(count?.n ?? 0) === 0) {
        await tx.execute(
          "UPDATE scenes SET type = 'chat', updated_at = ? WHERE id = ? AND type = 'card_gen'",
          [ts, previous],
        );
      }
    }
  });
}

/** "配置" Tab: single-select global book-idea scene (null clears it). */
export async function setBookIdeaScene(
  db: DB,
  sceneId: string | null,
): Promise<void> {
  const ts = now();
  await db.transaction(async tx => {
    if (!sceneId) {
      await tx.execute(
        "UPDATE scenes SET type = 'chat', updated_at = ? WHERE book_id IS NULL AND type = 'book_idea'",
        [ts],
      );
      return;
    }
    await tx.execute(
      "UPDATE scenes SET type = 'chat', updated_at = ? WHERE book_id IS NULL AND type = 'book_idea' AND id <> ?",
      [ts, sceneId],
    );
    await tx.execute('UPDATE scenes SET type = ?, updated_at = ? WHERE id = ?', [
      'book_idea',
      ts,
      sceneId,
    ]);
    await tx.execute(
      'UPDATE lore_categories SET scene_id = NULL, updated_at = ? WHERE scene_id = ?',
      [ts, sceneId],
    );
  });
}

// Legacy helpers kept for backward compatibility. M7.5 no longer reads or
// writes `scene_templates` / `scene_cards`.
export async function listSceneTemplates(db: DB, sceneId: string): Promise<MdTemplateRow[]> {
  return queryAll<MdTemplateRow>(
    db,
    `SELECT t.* FROM scene_templates st
       JOIN md_templates t ON t.id = st.template_id
      WHERE st.scene_id = ?
      ORDER BY st.sort ASC, t.sort ASC`,
    [sceneId],
  );
}

export async function setTemplates(db: DB, sceneId: string, ids: string[]): Promise<void> {
  await db.transaction(async tx => {
    await tx.execute('DELETE FROM scene_templates WHERE scene_id = ?', [sceneId]);
    for (let i = 0; i < ids.length; i++) {
      await tx.execute(
        'INSERT INTO scene_templates (scene_id, template_id, sort) VALUES (?, ?, ?)',
        [sceneId, ids[i], i],
      );
    }
  });
}

export async function listSceneCards(db: DB, sceneId: string): Promise<LoreItemRow[]> {
  return queryAll<LoreItemRow>(
    db,
    `SELECT i.* FROM scene_cards sc
       JOIN lore_items i ON i.id = sc.item_id
      WHERE sc.scene_id = ?
      ORDER BY sc.sort ASC, i.sort ASC`,
    [sceneId],
  );
}

export async function setCards(db: DB, sceneId: string, ids: string[]): Promise<void> {
  await db.transaction(async tx => {
    await tx.execute('DELETE FROM scene_cards WHERE scene_id = ?', [sceneId]);
    for (let i = 0; i < ids.length; i++) {
      await tx.execute('INSERT INTO scene_cards (scene_id, item_id, sort) VALUES (?, ?, ?)', [
        sceneId,
        ids[i],
        i,
      ]);
    }
  });
}
