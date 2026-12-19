import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, queryOne, run, type Executor } from '../sql';
import type { EventVolumeLink } from '../types';
import { assertSameBook, requireCard } from './relations';

export async function listEventVolumes(
  db: Executor,
  eventId: string,
): Promise<EventVolumeLink[]> {
  return queryAll<EventVolumeLink>(
    db,
    `SELECT ev.event_id AS event_id, ev.volume_id AS volume_id,
            i.title AS volume_title, i.category_id AS category_id,
            c.name AS category_name
       FROM event_volumes ev
       JOIN lore_items i ON i.id = ev.volume_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE ev.event_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [eventId],
  );
}

export async function addEventVolume(
  db: DB,
  input: { eventId: string; volumeId: string },
): Promise<void> {
  await db.transaction(async tx => {
    const event = await requireCard(tx, input.eventId, 'event');
    const volume = await requireCard(tx, input.volumeId, 'volume');
    assertSameBook(event, volume);
    const existing = await queryOne<{ event_id: string }>(
      tx,
      'SELECT event_id FROM event_volumes WHERE event_id = ? AND volume_id = ?',
      [input.eventId, input.volumeId],
    );
    if (existing) {
      throw new Error('该篇纲已关联此事件。');
    }
    await run(tx, 'INSERT INTO event_volumes (event_id, volume_id) VALUES (?, ?)', [
      input.eventId,
      input.volumeId,
    ]);
  });
}

export async function removeEventVolume(
  db: Executor,
  input: { eventId: string; volumeId: string },
): Promise<void> {
  await run(db, 'DELETE FROM event_volumes WHERE event_id = ? AND volume_id = ?', [
    input.eventId,
    input.volumeId,
  ]);
}
