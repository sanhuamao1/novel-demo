import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run, type Executor } from '../sql';
import type { NarrativeBeatRow, NarrativeBeatView } from '../types';
import { assertSameBook, requireCard } from './relations';

export async function listNarrativeBeats(
  db: Executor,
  lineId: string,
): Promise<NarrativeBeatView[]> {
  return queryAll<NarrativeBeatView>(
    db,
    `SELECT b.*,
            i.title AS event_title, i.category_id AS event_category_id,
            c.name AS event_category_name
       FROM narrative_beats b
       JOIN lore_items i ON i.id = b.event_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE b.line_id = ?
      ORDER BY b.sort ASC, b.created_at ASC`,
    [lineId],
  );
}

export const getNarrativeBeats = listNarrativeBeats;

export async function listNarrativeBeatsByEvent(
  db: Executor,
  eventId: string,
): Promise<(NarrativeBeatView & { line_title: string })[]> {
  return queryAll<NarrativeBeatView & { line_title: string }>(
    db,
    `SELECT b.*,
            i.title AS event_title, i.category_id AS event_category_id,
            c.name AS event_category_name, li.title AS line_title
       FROM narrative_beats b
       JOIN lore_items i ON i.id = b.event_id
       JOIN lore_categories c ON c.id = i.category_id
       JOIN lore_items li ON li.id = b.line_id
      WHERE b.event_id = ?
      ORDER BY b.sort ASC, b.created_at ASC`,
    [eventId],
  );
}

export async function createNarrativeBeat(
  db: DB,
  input: {
    lineId: string;
    eventId: string;
    sort?: number;
    changeType?: string;
    changeDescription?: string;
    impact?: string;
  },
): Promise<NarrativeBeatRow> {
  let created: NarrativeBeatRow | null = null;
  await db.transaction(async tx => {
    const line = await requireCard(tx, input.lineId, 'narrative_line');
    const event = await requireCard(tx, input.eventId, 'event');
    assertSameBook(line, event);
    const id = makeId();
    const ts = now();
    const sort =
      input.sort ??
      (await nextSort(tx, 'narrative_beats', 'line_id = ?', [input.lineId]));
    const changeType = (input.changeType ?? '').trim();
    const changeDescription = (input.changeDescription ?? '').trim();
    const impact = (input.impact ?? '').trim();
    await run(
      tx,
      `INSERT INTO narrative_beats
         (id, line_id, event_id, sort, change_type, change_description, impact, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.lineId,
        input.eventId,
        sort,
        changeType,
        changeDescription,
        impact,
        ts,
        ts,
      ],
    );
    created = {
      id,
      line_id: input.lineId,
      event_id: input.eventId,
      sort,
      change_type: changeType,
      change_description: changeDescription,
      impact,
      created_at: ts,
      updated_at: ts,
    };
  });
  if (!created) {
    throw new Error('创建叙事元素失败。');
  }
  return created;
}

export async function updateNarrativeBeat(
  db: DB,
  id: string,
  patch: {
    eventId?: string;
    sort?: number;
    changeType?: string;
    changeDescription?: string;
    impact?: string;
  },
): Promise<void> {
  await db.transaction(async tx => {
    const existing = await queryOne<NarrativeBeatRow>(
      tx,
      'SELECT * FROM narrative_beats WHERE id = ?',
      [id],
    );
    if (!existing) {
      throw new Error('叙事元素不存在。');
    }
    const eventId = patch.eventId ?? existing.event_id;
    if (eventId !== existing.event_id) {
      const line = await requireCard(tx, existing.line_id, 'narrative_line');
      const event = await requireCard(tx, eventId, 'event');
      assertSameBook(line, event);
    }
    const sort = patch.sort ?? existing.sort;
    const changeType =
      patch.changeType !== undefined ? patch.changeType.trim() : existing.change_type;
    const changeDescription =
      patch.changeDescription !== undefined
        ? patch.changeDescription.trim()
        : existing.change_description;
    const impact = patch.impact !== undefined ? patch.impact.trim() : existing.impact;
    await run(
      tx,
      `UPDATE narrative_beats
          SET event_id = ?, sort = ?, change_type = ?, change_description = ?,
              impact = ?, updated_at = ?
        WHERE id = ?`,
      [eventId, sort, changeType, changeDescription, impact, now(), id],
    );
  });
}

export async function deleteNarrativeBeat(db: Executor, id: string): Promise<void> {
  await run(db, 'DELETE FROM narrative_beats WHERE id = ?', [id]);
}

export async function reorderNarrativeBeats(
  db: DB,
  lineId: string,
  orderedIds: string[],
): Promise<void> {
  const ts = now();
  await db.transaction(async tx => {
    for (let i = 0; i < orderedIds.length; i++) {
      await tx.execute(
        'UPDATE narrative_beats SET sort = ?, updated_at = ? WHERE id = ? AND line_id = ?',
        [i, ts, orderedIds[i], lineId],
      );
    }
  });
}
