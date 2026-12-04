import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../lib/id';
import { SKELETONS } from './presets';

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
    const existing = await db.execute('SELECT id FROM md_templates WHERE key = ? LIMIT 1', [
      t.key,
    ]);
    if ((existing.rows?.length ?? 0) > 0) {
      continue;
    }
    await db.execute(
      `INSERT INTO md_templates
        (id, key, name, kind, content, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [makeId(), t.key, t.name, t.kind, t.content, i, ts, ts],
    );
  }
}

export const SEED_EXPECTED = {
  categories: 0,
  skeletons: SKELETONS.length,
  templates: SKELETONS.length,
};
