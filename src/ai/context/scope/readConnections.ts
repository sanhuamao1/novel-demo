import type { DB } from '@op-engineering/op-sqlite';
import { queryAll } from '../../../db/sql';
import { listRelationsByBook } from '../../../db/repos/relations';
import { loadReadView } from './readView';
import type { ReadScope } from './readScope';

/** Both endpoints must be visible. Writing reads never expose planned node details. */
export async function readConnections(db: DB, scope: ReadScope, id?: string): Promise<unknown> {
  if (!scope.bookId) return { error: '尚未绑定作品' };
  const view = await loadReadView(db, scope);
  const visible = new Map(view.cards.map(c => [c.id, c]));
  if (id && !visible.has(id)) return { error: '卡片不存在或不在当前资料范围内' };
  const matches = (a: string, b: string) => visible.has(a) && visible.has(b) && (!id || a === id || b === id);
  const relations = (await listRelationsByBook(db, scope.bookId))
    .filter(r => matches(r.source_item_id, r.target_item_id))
    .map(r => ({ sourceId: r.source_item_id, targetId: r.target_item_id,
      direction: r.direction, description: r.description, note: r.note }));
  const allowPlans = scope.mode === 'global' || scope.mode === 'planning';
  const beats = allowPlans ? (await queryAll<{
    line_id: string; event_id: string; sort: number; change_type: string; change_description: string;
    state_before: string; state_after: string; impact: string;
  }>(db, `SELECT b.* FROM narrative_beats b JOIN lore_items l ON l.id = b.line_id
    JOIN lore_items e ON e.id = b.event_id AND e.book_id = l.book_id
    WHERE l.book_id = ? ORDER BY b.line_id, b.sort, b.created_at, b.id`, [scope.bookId]))
    .filter(b => matches(b.line_id, b.event_id))
    .map(b => ({ lineId: b.line_id, eventId: b.event_id, sort: b.sort, changeType: b.change_type,
      changeDescription: b.change_description, stateBefore: b.state_before, stateAfter: b.state_after, impact: b.impact })) : [];
  const subjects = allowPlans ? (await queryAll<{ line_id: string; item_id: string; role: string }>(db,
    `SELECT s.* FROM narrative_subjects s JOIN lore_items l ON l.id = s.line_id
      JOIN lore_items i ON i.id = s.item_id AND i.book_id = l.book_id WHERE l.book_id = ?`, [scope.bookId]))
    .filter(s => matches(s.line_id, s.item_id))
    .map(s => ({ lineId: s.line_id, itemId: s.item_id, role: s.role })) : [];
  const lines = allowPlans ? (await queryAll<{ line_id: string; initial_state: string }>(db,
    `SELECT d.* FROM narrative_details d JOIN lore_items i ON i.id = d.line_id WHERE i.book_id = ?`, [scope.bookId]))
    .filter(l => visible.get(l.line_id)?.placement === 'narrative' && (!id || l.line_id === id || beats.some(b => b.lineId === l.line_id)))
    .map(l => ({ lineId: l.line_id, initialState: l.initial_state })) : [];
  return { relations, beats, subjects, lines };
}
