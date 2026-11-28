import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { canEditSceneField, type SceneEditableField } from '../../lib/sceneModel';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
import type { SceneRow } from '../types';

export { canEditSceneField, type SceneEditableField };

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
 * Menu scenes shown in the editor's fixed AI bar. Includes global scenes
 * (`book_id IS NULL`, e.g. the built-in polish/summary) alongside the book's
 * own menu scenes. The UI dispatches each entry by its `run_mode`.
 */
export async function listMenuScenes(db: DB, bookId: string): Promise<SceneRow[]> {
  return queryAll<SceneRow>(
    db,
    `SELECT * FROM scenes
      WHERE "group" = 'menu' AND (book_id = ? OR book_id IS NULL)
      ORDER BY sort ASC, created_at ASC`,
    [bookId],
  );
}

export async function getScene(db: DB, id: string): Promise<SceneRow | null> {
  return queryOne<SceneRow>(db, 'SELECT * FROM scenes WHERE id = ?', [id]);
}

export async function countScenesForBook(db: DB, bookId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    db,
    'SELECT COUNT(*) AS n FROM scenes WHERE book_id = ? OR book_id IS NULL',
    [bookId],
  );
  return Number(row?.n ?? 0);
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
  group?: SceneRow['group'];
  runMode?: SceneRow['run_mode'];
  outputTemplateId?: string | null;
  systemPrompt?: string;
  sceneModelJson?: string;
};

/** New custom scenes default to a menu action (i.e. appear in the AI bar). */
export async function createScene(db: DB, input: CreateSceneInput): Promise<SceneRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新场景';
  const icon = input.icon ?? '';
  const group = input.group ?? 'menu';
  const runMode = input.runMode ?? 'polish';
  const outputTemplateId = input.outputTemplateId ?? null;
  const systemPrompt = input.systemPrompt ?? '';
  const sceneModelJson = input.sceneModelJson?.trim() ? input.sceneModelJson : '{}';
  const sort = await nextSort(db, 'scenes', 'book_id = ?', [input.bookId]);

  await run(
    db,
    `INSERT INTO scenes
       (id, book_id, name, icon, "group", run_mode, output_kind, system_prompt, switches,
        ai_config_id, output_template_id, scene_model_json, is_builtin,
        target_category_id, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'text', ?, '{}', NULL, ?, ?, 0, NULL, ?, ?, ?)`,
    [
      id,
      input.bookId,
      name,
      icon,
      group,
      runMode,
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
    group,
    run_mode: runMode,
    output_kind: 'text',
    system_prompt: systemPrompt,
    switches: '{}',
    ai_config_id: null,
    output_template_id: outputTemplateId,
    scene_model_json: sceneModelJson,
    is_builtin: 0,
    target_category_id: null,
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
 * "配置" Tab: point a generator scene at its target category (null = unbind).
 * One category has a single generator, so binding clears any other scene that
 * targeted the same category; binding moves the scene into the `card` group
 * with the `cards` executor.
 */
export async function setSceneTargetCategory(
  db: DB,
  sceneId: string,
  categoryId: string | null,
): Promise<void> {
  const ts = now();
  await db.transaction(async tx => {
    if (categoryId) {
      await tx.execute(
        'UPDATE scenes SET target_category_id = NULL, updated_at = ? WHERE target_category_id = ? AND id <> ?',
        [ts, categoryId, sceneId],
      );
      await tx.execute(
        `UPDATE scenes
            SET target_category_id = ?, "group" = 'card', run_mode = 'cards', updated_at = ?
          WHERE id = ?`,
        [categoryId, ts, sceneId],
      );
      return;
    }
    // Unbinding returns the scene to the menu group / polish executor.
    await tx.execute(
      `UPDATE scenes
          SET target_category_id = NULL, "group" = 'menu', run_mode = 'polish', updated_at = ?
        WHERE id = ?`,
      [ts, sceneId],
    );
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
        `UPDATE scenes
            SET "group" = 'menu', run_mode = 'polish', updated_at = ?
          WHERE book_id IS NULL AND "group" = 'idea'`,
        [ts],
      );
      return;
    }
    await tx.execute(
      `UPDATE scenes
          SET "group" = 'menu', run_mode = 'polish', updated_at = ?
        WHERE book_id IS NULL AND "group" = 'idea' AND id <> ?`,
      [ts, sceneId],
    );
    await tx.execute(
      `UPDATE scenes
          SET "group" = 'idea', run_mode = 'cards', target_category_id = NULL, updated_at = ?
        WHERE id = ?`,
      [ts, sceneId],
    );
  });
}
