import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, queryOne, run, type Executor } from '../sql';
import type { NarrativeDetails, NarrativeSubjectView } from '../types';
import { assertSameBook, requireCard } from './relations';

export async function getNarrativeDetails(db: Executor, lineId: string): Promise<NarrativeDetails | null> {
  return queryOne(db, 'SELECT * FROM narrative_details WHERE line_id = ?', [lineId]);
}

export async function setNarrativeInitialState(db: DB, lineId: string, initialState: string): Promise<void> {
  await db.transaction(async tx => {
    await requireCard(tx, lineId, 'narrative_line');
    if (!(await getNarrativeDetails(tx, lineId))) throw new Error('叙事初态记录不存在。');
    await run(tx, 'UPDATE narrative_details SET initial_state = ? WHERE line_id = ?', [initialState.trim(), lineId]);
  });
}

export async function listNarrativeSubjects(db: Executor, lineId: string): Promise<NarrativeSubjectView[]> {
  return queryAll(db, `SELECT s.*, i.title AS item_title, i.category_id, c.name AS category_name
    FROM narrative_subjects s JOIN lore_items i ON i.id = s.item_id
    JOIN lore_categories c ON c.id = i.category_id WHERE s.line_id = ? ORDER BY i.title, i.id`, [lineId]);
}

export async function listNarrativeLinesBySubject(db: Executor, itemId: string): Promise<NarrativeSubjectView[]> {
  return queryAll(db, `SELECT s.*, i.title AS item_title, i.category_id, c.name AS category_name
    FROM narrative_subjects s JOIN lore_items i ON i.id = s.line_id
    JOIN lore_categories c ON c.id = i.category_id WHERE s.item_id = ? ORDER BY i.title, i.id`, [itemId]);
}

export async function addNarrativeSubject(db: DB, input: { lineId: string; itemId: string; role?: string }): Promise<void> {
  await db.transaction(async tx => {
    const line = await requireCard(tx, input.lineId, 'narrative_line');
    const item = await requireCard(tx, input.itemId);
    assertSameBook(line, item);
    if (line.id === item.id) throw new Error('叙事线不能追踪自身。');
    const existing = await queryOne(tx, 'SELECT 1 FROM narrative_subjects WHERE line_id = ? AND item_id = ?', [line.id, item.id]);
    if (existing) throw new Error('该卡片已是此线的追踪对象。');
    await run(tx, 'INSERT INTO narrative_subjects(line_id, item_id, role) VALUES (?, ?, ?)', [line.id, item.id, input.role?.trim() ?? '']);
  });
}

export async function updateNarrativeSubjectRole(db: Executor, lineId: string, itemId: string, role: string): Promise<void> {
  const count = await run(db, 'UPDATE narrative_subjects SET role = ? WHERE line_id = ? AND item_id = ?', [role.trim(), lineId, itemId]);
  if (!count) throw new Error('追踪关联不存在。');
}

export async function removeNarrativeSubject(db: Executor, lineId: string, itemId: string): Promise<void> {
  await run(db, 'DELETE FROM narrative_subjects WHERE line_id = ? AND item_id = ?', [lineId, itemId]);
}
