import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { findRefs } from '../../lib/refs';
import { nextSort, now, queryAll, queryOne, run } from '../sql';
import type { MdTemplateRow, TemplateKind } from '../types';

export type { TemplateKind };

/** A category or scene that references a template (for the usage pills). */
export type TemplateBinding = {
  id: string;
  name: string;
  icon: string;
  builtin_key: string | null;
};

export type TemplateWithUsage = MdTemplateRow & {
  usage: number;
  /** Categories that prefill new cards from this skeleton. */
  categories: TemplateBinding[];
  /** Scenes that bind this skeleton for AI generation. */
  scenes: TemplateBinding[];
};

export async function listByKind(db: DB, kind: TemplateKind): Promise<MdTemplateRow[]> {
  return queryAll<MdTemplateRow>(
    db,
    'SELECT * FROM md_templates WHERE kind = ? ORDER BY sort ASC, created_at ASC',
    [kind],
  );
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
    builtin_key: string | null;
    template_id: string;
  }>(
    db,
    `SELECT id, name, icon, builtin_key, card_template_id AS template_id
       FROM lore_categories
      WHERE card_template_id IS NOT NULL`,
  );

  const sceneRows = await queryAll<{
    id: string;
    name: string;
    icon: string;
    builtin_key: string | null;
    system_prompt: string;
    output_template_id: string | null;
  }>(
    db,
    `SELECT id, name, icon, builtin_key, system_prompt, output_template_id
       FROM scenes`,
  );

  const categoriesByTemplate = new Map<string, TemplateBinding[]>();
  for (const row of categoryRows) {
    const list = categoriesByTemplate.get(row.template_id) ?? [];
    list.push({ id: row.id, name: row.name, icon: row.icon, builtin_key: row.builtin_key });
    categoriesByTemplate.set(row.template_id, list);
  }

  const scenesByTemplate = new Map<string, TemplateBinding[]>();
  for (const row of sceneRows) {
    const bound = new Set<string>();
    for (const ref of findRefs(row.system_prompt)) {
      if (ref.kind === 'template') {
        bound.add(ref.id);
      }
    }
    if (row.output_template_id) {
      bound.add(row.output_template_id);
    }
    for (const templateId of bound) {
      const list = scenesByTemplate.get(templateId) ?? [];
      list.push({ id: row.id, name: row.name, icon: row.icon, builtin_key: row.builtin_key });
      scenesByTemplate.set(templateId, list);
    }
  }

  return rows.map(row => {
    const categories = categoriesByTemplate.get(row.id) ?? [];
    const scenes = scenesByTemplate.get(row.id) ?? [];
    return {
      ...row,
      usage: scenes.length,
      categories,
      scenes,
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
  const name =
    input.name.trim() ||
    (input.kind === 'skeleton'
      ? '新建骨架'
      : input.kind === 'output'
        ? '新建输出要求'
        : '新建提示词片段');
  const content = input.content ?? '';
  const sort = await nextSort(db, 'md_templates', '1 = 1');
  await run(
    db,
    `INSERT INTO md_templates
       (id, name, kind, content, is_preset, builtin_key, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, NULL, ?, ?, ?)`,
    [id, name, input.kind, content, sort, ts, ts],
  );
  return {
    id,
    name,
    kind: input.kind,
    content,
    is_preset: 0,
    builtin_key: null,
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
  if (!row || row.is_preset === 1) {
    return false;
  }
  await run(db, 'DELETE FROM md_templates WHERE id = ?', [id]);
  return true;
}
