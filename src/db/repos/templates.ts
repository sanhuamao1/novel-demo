import type { DB } from '@op-engineering/op-sqlite';
import { now, queryAll, queryOne, run } from '../sql';
import type { MdTemplateRow } from '../types';

export type TemplateKind = 'skeleton' | 'prompt';

export async function listByKind(db: DB, kind: TemplateKind): Promise<MdTemplateRow[]> {
  return queryAll<MdTemplateRow>(
    db,
    'SELECT * FROM md_templates WHERE kind = ? ORDER BY sort ASC, created_at ASC',
    [kind],
  );
}

export async function getTemplate(db: DB, id: string): Promise<MdTemplateRow | null> {
  return queryOne<MdTemplateRow>(db, 'SELECT * FROM md_templates WHERE id = ?', [id]);
}

export async function updateTemplate(
  db: DB,
  input: { id: string; name: string; content: string },
): Promise<void> {
  await run(db, 'UPDATE md_templates SET name = ?, content = ?, updated_at = ? WHERE id = ?', [
    input.name.trim() || '未命名模板',
    input.content,
    now(),
    input.id,
  ]);
}
