import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
import type { PresetRow } from '../types';

export async function listPresets(db: DB, bookId: string): Promise<PresetRow[]> {
  return queryAll<PresetRow>(
    db,
    'SELECT * FROM presets WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
  );
}

export async function getPreset(db: DB, id: string): Promise<PresetRow | null> {
  return queryOne<PresetRow>(db, 'SELECT * FROM presets WHERE id = ?', [id]);
}

export async function countPresetsForBook(db: DB, bookId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    db,
    'SELECT COUNT(*) AS n FROM presets WHERE book_id = ?',
    [bookId],
  );
  return Number(row?.n ?? 0);
}

export type CreatePresetInput = {
  bookId: string;
  name: string;
  icon?: string;
  capabilityKey: string;
  instruction?: string;
  attachmentsJson?: string;
  snippetIdsJson?: string;
  modelJson?: string;
};

export async function createPreset(db: DB, input: CreatePresetInput): Promise<PresetRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新预设';
  const icon = input.icon ?? '';
  const instruction = input.instruction ?? '';
  const attachmentsJson = input.attachmentsJson ?? '[]';
  const snippetIdsJson = input.snippetIdsJson ?? '[]';
  const modelJson = input.modelJson?.trim() ? input.modelJson : '{}';
  const sort = await nextSort(db, 'presets', 'book_id = ?', [input.bookId]);

  await run(
    db,
    `INSERT INTO presets
       (id, book_id, name, icon, capability_key, instruction,
        attachments_json, snippet_ids_json, model_json, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.bookId,
      name,
      icon,
      input.capabilityKey,
      instruction,
      attachmentsJson,
      snippetIdsJson,
      modelJson,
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
    capability_key: input.capabilityKey,
    instruction,
    attachments_json: attachmentsJson,
    snippet_ids_json: snippetIdsJson,
    model_json: modelJson,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export type PresetPatch = Partial<{
  name: string;
  icon: string;
  capability_key: string;
  instruction: string;
  attachments_json: string;
  snippet_ids_json: string;
  model_json: string;
}>;

const PATCH_COLUMNS: Record<keyof PresetPatch, string> = {
  name: 'name',
  icon: 'icon',
  capability_key: 'capability_key',
  instruction: 'instruction',
  attachments_json: 'attachments_json',
  snippet_ids_json: 'snippet_ids_json',
  model_json: 'model_json',
};

export async function updatePreset(db: DB, id: string, patch: PresetPatch): Promise<void> {
  const sets: string[] = [];
  const params: Scalar[] = [];
  for (const key of Object.keys(patch) as (keyof PresetPatch)[]) {
    const value = patch[key];
    if (value === undefined) {
      continue;
    }
    sets.push(`${PATCH_COLUMNS[key]} = ?`);
    params.push(value);
  }
  if (sets.length === 0) {
    return;
  }
  sets.push('updated_at = ?');
  params.push(now(), id);
  await run(db, `UPDATE presets SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function deletePreset(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM presets WHERE id = ?', [id]);
}
