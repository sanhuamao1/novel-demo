import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { canEditSceneField, type SceneEditableField } from '../../lib/sceneModel';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
import type { SceneRole, SceneRow } from '../types';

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
 * Menu-action scenes shown in the editor's fixed AI bar: roles whose entry group
 * is `menu` (polish/summary). Includes global scenes (`book_id IS NULL`).
 */
export async function listMenuScenes(db: DB, bookId: string): Promise<SceneRow[]> {
  return queryAll<SceneRow>(
    db,
    `SELECT * FROM scenes
      WHERE role IN ('polish', 'summary') AND (book_id = ? OR book_id IS NULL)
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
  role?: SceneRole;
  systemPrompt?: string;
  sceneModelJson?: string;
  contexts?: string[];
};

/** New custom scenes default to the menu `polish` role (appear in the AI bar). */
export async function createScene(db: DB, input: CreateSceneInput): Promise<SceneRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新场景';
  const icon = input.icon ?? '';
  const role = input.role ?? 'polish';
  const systemPrompt = input.systemPrompt ?? '';
  const sceneModelJson = input.sceneModelJson?.trim() ? input.sceneModelJson : '{}';
  const contextJson = JSON.stringify(input.contexts ?? []);
  const sort = await nextSort(db, 'scenes', 'book_id = ?', [input.bookId]);

  await run(
    db,
    `INSERT INTO scenes
       (id, book_id, name, icon, role, system_prompt, scene_model_json,
        context_json, is_builtin, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [
      id,
      input.bookId,
      name,
      icon,
      role,
      systemPrompt,
      sceneModelJson,
      contextJson,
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
    role,
    system_prompt: systemPrompt,
    scene_model_json: sceneModelJson,
    context_json: contextJson,
    is_builtin: 0,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export type ScenePatch = Partial<{
  name: string;
  icon: string;
  system_prompt: string;
  role: SceneRole;
  scene_model_json: string;
  context_json: string;
}>;

const PATCH_COLUMNS: Record<keyof ScenePatch, string> = {
  name: 'name',
  icon: 'icon',
  system_prompt: 'system_prompt',
  role: 'role',
  scene_model_json: 'scene_model_json',
  context_json: 'context_json',
};

const FIELD_BY_PATCH: Record<keyof ScenePatch, SceneEditableField> = {
  name: 'name',
  icon: 'icon',
  system_prompt: 'system_prompt',
  role: 'role',
  scene_model_json: 'scene_model_json',
  context_json: 'context_json',
};

/**
 * Patch a scene. Built-in scenes only accept `system_prompt` and
 * `scene_model_json`; other fields are ignored at the repository layer (not
 * just hidden in the UI).
 *
 * When a custom scene's `role` changes away from `card`, any category that used
 * it as its generator (`card_gen_scene_id`) is cleared, so no category points at
 * a scene that is no longer a card generator.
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

  await db.transaction(async tx => {
    await tx.execute(`UPDATE scenes SET ${sets.join(', ')} WHERE id = ?`, params);
    if (patch.role !== undefined && patch.role !== 'card' && scene.role === 'card') {
      await tx.execute(
        'UPDATE lore_categories SET card_gen_scene_id = NULL, updated_at = ? WHERE card_gen_scene_id = ?',
        [now(), id],
      );
    }
  });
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
