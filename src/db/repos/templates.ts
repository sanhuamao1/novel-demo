import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run } from '../sql';
import type { MdTemplateRow, TemplateKind } from '../types';

export type { TemplateKind };

/** A category that references a template (for the usage pills). */
export type TemplateBinding = {
  id: string;
  name: string;
  icon: string;
};

export type TemplateWithUsage = MdTemplateRow & {
  usage: number;
  /** Categories that prefill new cards from this skeleton. */
  categories: TemplateBinding[];
};

export async function listByKind(db: DB, kind: TemplateKind): Promise<MdTemplateRow[]> {
  return queryAll<MdTemplateRow>(
    db,
    'SELECT * FROM md_templates WHERE kind = ? ORDER BY sort ASC, created_at ASC',
    [kind],
  );
}

export async function getTemplateByKey(db: DB, key: string): Promise<MdTemplateRow | null> {
  return queryOne<MdTemplateRow>(db, 'SELECT * FROM md_templates WHERE key = ? LIMIT 1', [key]);
}

export async function listWithUsage(db: DB): Promise<TemplateWithUsage[]> {
  const rows = await queryAll<MdTemplateRow>(
    db,
    'SELECT * FROM md_templates ORDER BY sort ASC, created_at ASC',
  );

  const categoryRows = await queryAll<{
    id: string;
    name: string;
    icon: string;
    template_id: string;
  }>(
    db,
    `SELECT id, name, icon, card_template_id AS template_id
       FROM lore_categories
      WHERE card_template_id IS NOT NULL`,
  );

  const categoriesByTemplate = new Map<string, TemplateBinding[]>();
  for (const row of categoryRows) {
    const list = categoriesByTemplate.get(row.template_id) ?? [];
    list.push({ id: row.id, name: row.name, icon: row.icon });
    categoriesByTemplate.set(row.template_id, list);
  }

  return rows.map(row => {
    const categories = categoriesByTemplate.get(row.id) ?? [];
    return {
      ...row,
      usage: categories.length,
      categories,
    };
  });
}

export async function getTemplate(db: DB, id: string): Promise<MdTemplateRow | null> {
  return queryOne<MdTemplateRow>(db, 'SELECT * FROM md_templates WHERE id = ?', [id]);
}

export async function createTemplate(
  db: DB,
  input: { name: string; kind: TemplateKind; content?: string },
): Promise<MdTemplateRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新建骨架';
  const content = input.content ?? '';
  const sort = await nextSort(db, 'md_templates', '1 = 1');
  await run(
    db,
    `INSERT INTO md_templates
       (id, key, name, kind, content, sort, created_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`,
    [id, name, input.kind, content, sort, ts, ts],
  );
  return {
    id,
    key: null,
    name,
    kind: input.kind,
    content,
    sort,
    created_at: ts,
    updated_at: ts,
  };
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

export async function deleteTemplate(db: DB, id: string): Promise<boolean> {
  const row = await getTemplate(db, id);
  if (!row || row.key !== null) {
    return false;
  }
  await run(db, 'DELETE FROM md_templates WHERE id = ?', [id]);
  return true;
}
