import type { DB } from '@op-engineering/op-sqlite';
import {
  GLOBAL_SCENES,
  OUTPUT_TEMPLATES,
  PRESET_CATEGORIES,
  PROMPT_FRAGMENTS,
  SKELETONS,
  presetCategoryId,
  presetPromptId,
  presetSceneId,
  presetTemplateId,
} from './presets';

/**
 * Idempotent seed: fixed preset ids + `INSERT OR IGNORE`, so re-running on
 * every boot never duplicates rows. Global rows have `book_id = NULL`; M1's
 * book-creation transaction copies them per book.
 */
export async function seed(db: DB): Promise<void> {
  const ts = Date.now();

  for (let i = 0; i < PRESET_CATEGORIES.length; i++) {
    const c = PRESET_CATEGORIES[i];
    await db.execute(
      `INSERT OR IGNORE INTO lore_categories
        (id, book_id, name, icon, placement, view, enable_relation,
         rel_forward, rel_both, rel_desc, relations_text, graph_layout_json,
         scene_id, is_preset, builtin_key, sort, created_at, updated_at)
       VALUES (?, NULL, ?, '', ?, ?, 0, ?, ?, ?, '', '{}', NULL, 1, ?, ?, ?, ?)`,
      [
        presetCategoryId(c.key),
        c.name,
        c.placement,
        c.view,
        c.relForward,
        c.relBoth,
        c.relDesc,
        c.key,
        i,
        ts,
        ts,
      ],
    );
  }

  const templates = [...SKELETONS, ...PROMPT_FRAGMENTS, ...OUTPUT_TEMPLATES];
  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    const id =
      t.kind === 'prompt' ? presetPromptId(t.key) : presetTemplateId(t.key);
    await db.execute(
      `INSERT OR IGNORE INTO md_templates
        (id, name, kind, content, is_preset, builtin_key, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [id, t.name, t.kind, t.content, t.key, i, ts, ts],
    );
  }

  for (let i = 0; i < GLOBAL_SCENES.length; i++) {
    const s = GLOBAL_SCENES[i];
    await db.execute(
      `INSERT OR IGNORE INTO scenes
        (id, book_id, name, icon, type, output_kind, system_prompt, switches,
         ai_config_id, output_template_id, scene_model_json, is_builtin, builtin_key,
         sort, created_at, updated_at)
       VALUES (?, NULL, ?, '', ?, 'text', ?, '{}', NULL, ?, '{}', 1, ?, ?, ?, ?)`,
      [
        presetSceneId(s.key),
        s.name,
        s.type,
        s.systemPrompt,
        s.outputTemplateKey ? presetTemplateId(s.outputTemplateKey) : null,
        s.key,
        i,
        ts,
        ts,
      ],
    );
  }
}

export const SEED_EXPECTED = {
  categories: PRESET_CATEGORIES.length,
  skeletons: SKELETONS.length,
  prompts: PROMPT_FRAGMENTS.length,
  outputs: OUTPUT_TEMPLATES.length,
  templates:
    SKELETONS.length + PROMPT_FRAGMENTS.length + OUTPUT_TEMPLATES.length,
  scenes: GLOBAL_SCENES.length,
};
