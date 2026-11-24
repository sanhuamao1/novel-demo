import type { DB } from '@op-engineering/op-sqlite';
import { now, queryOne, run } from '../sql';

/** Category-level relation text (one line per relation). Parsing is M4. */
export async function getRelationsText(db: DB, categoryId: string): Promise<string> {
  const row = await queryOne<{ relations_text: string }>(
    db,
    'SELECT relations_text FROM lore_categories WHERE id = ?',
    [categoryId],
  );
  return row?.relations_text ?? '';
}

export async function setRelationsText(
  db: DB,
  categoryId: string,
  text: string,
): Promise<void> {
  await run(db, 'UPDATE lore_categories SET relations_text = ?, updated_at = ? WHERE id = ?', [
    text,
    now(),
    categoryId,
  ]);
}
