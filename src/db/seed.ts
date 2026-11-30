import type { DB } from '@op-engineering/op-sqlite';
import {
  GLOBAL_SCENES,
  SKELETONS,
  presetSceneId,
  presetTemplateId,
} from './presets';

/**
 * Idempotent seed: fixed preset ids + `INSERT OR IGNORE`, so re-running on
 * every boot never duplicates rows. Only templates and global scenes are
 * seeded; preset categories are copied straight into each new book from
 * `PRESET_CATEGORIES`, so no global category rows are needed.
 */
export async function seed(db: DB): Promise<void> {
  const ts = Date.now();

  const templates = SKELETONS;
  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    const id = presetTemplateId(t.key);
    await db.execute(
      `INSERT OR IGNORE INTO md_templates
        (id, name, kind, content, is_preset, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
      [id, t.name, t.kind, t.content, i, ts, ts],
    );
  }

  for (let i = 0; i < GLOBAL_SCENES.length; i++) {
    const s = GLOBAL_SCENES[i];
    await db.execute(
      `INSERT OR IGNORE INTO scenes
        (id, book_id, name, icon, role, system_prompt, scene_model_json,
         context_json, is_builtin, sort, created_at, updated_at)
       VALUES (?, NULL, ?, '', ?, ?, ?, ?, 1, ?, ?, ?)`,
      [
        presetSceneId(s.key),
        s.name,
        s.role,
        s.systemPrompt,
        JSON.stringify(s.sceneModel ?? {}),
        JSON.stringify(s.contexts ?? []),
        i,
        ts,
        ts,
      ],
    );
  }
}

export const SEED_EXPECTED = {
  categories: 0,
  skeletons: SKELETONS.length,
  templates: SKELETONS.length,
  scenes: GLOBAL_SCENES.length,
};
