import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../lib/id';
import { fnv1a } from '../lib/hash';
import { CATEGORY } from '../lib/keys';
import { SKELETONS } from './presets';

// Previous built-in fingerprints, including the intermediate narrative drafts.
// Custom templates have no key. Edited built-ins are also left intact.
export const LEGACY_TEMPLATE_HASHES: Record<string, readonly string[]> = {
  work: ['76e4d5e2', '4b472b15'],
  character: ['1a1c7f04'],
  place: ['04b2d68a'],
  org: ['bd13419d'],
  item: ['b4c73406'],
  world: ['42b32200'],
  outline_overall: ['afccc0da'],
  outline_volume: ['e00fbbce'],
  event: ['6c2cc444', 'b0a2891a'],
  narrative_goal: ['b16bcac4', 'f1f60e03', '1c20cd1f', '4b42da32'],
  narrative_relation: ['b9a791dc', '46ff033b', '722a9866', '51e4ae8b'],
  narrative_growth: ['996ce1b5', 'a8464d89', 'f9df6938', '9d6befe6'],
  narrative_suspense: ['b37bd0ef', '7c78a06e', 'a3d2edc5', 'ac904e11'],
  narrative_world: ['81b42ac7', '46eff7f7', 'df300763', '11b1456f'],
  narrative_theme: ['312c1dc9', '760474e5', '518d25c4', 'd09abf9a'],
};

/**
 * Idempotent seed of built-in skeleton templates. Each row has a random `id` and
 * a stable `key`; the seed skips any key that already exists, so re-running on
 * every boot never duplicates rows and never rewrites ids.
 *
 * Capabilities are code constants, so nothing else is seeded here. Preset
 * categories are copied straight into each new book from `PRESET_CATEGORIES`.
 */
export async function seed(db: DB): Promise<void> {
  const ts = Date.now();

  for (let i = 0; i < SKELETONS.length; i++) {
    const t = SKELETONS[i];
    const existing = await db.execute('SELECT id, content FROM md_templates WHERE key = ? LIMIT 1', [
      t.key,
    ]);
    if ((existing.rows?.length ?? 0) > 0) {
      const row = existing.rows[0] as { id: string; content: string };
      if (LEGACY_TEMPLATE_HASHES[t.key]?.includes(fnv1a(row.content.replace(/\r\n/g, '\n')))) {
        await db.execute('UPDATE md_templates SET content = ?, updated_at = ? WHERE id = ? AND content = ?', [
          t.content, ts, row.id, row.content,
        ]);
      }
      continue;
    }
    await db.execute(
      `INSERT INTO md_templates
        (id, key, name, kind, content, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [makeId(), t.key, t.name, t.kind, t.content, i, ts, ts],
    );
  }

  // These built-in categories previously allowed only one document. Preserve
  // their cards while enabling multiple independent lines in existing books.
  await db.execute(
    `UPDATE lore_categories SET view = 'card', updated_at = ?
      WHERE placement = 'narrative' AND view = 'document' AND key IN (?, ?, ?)`,
    [ts, CATEGORY.narrative_goal, CATEGORY.narrative_world, CATEGORY.narrative_theme],
  );
}

export const SEED_EXPECTED = {
  categories: 0,
  skeletons: SKELETONS.length,
  templates: SKELETONS.length,
};
