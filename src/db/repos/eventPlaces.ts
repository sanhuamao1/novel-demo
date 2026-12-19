import type { DB } from '@op-engineering/op-sqlite';
import { run, queryAll, queryOne, type Executor } from '../sql';
import type { EventPlaceLink } from '../types';
import { assertSameBook, requireCard } from './relations';

export async function listEventPlaces(
  db: Executor,
  eventId: string,
): Promise<EventPlaceLink[]> {
  return queryAll<EventPlaceLink>(
    db,
    `SELECT ep.event_id AS event_id, ep.place_id AS place_id,
            i.title AS place_title, i.category_id AS category_id,
            c.name AS category_name
       FROM event_places ep
       JOIN lore_items i ON i.id = ep.place_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE ep.event_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [eventId],
  );
}

export const getEventPlaces = listEventPlaces;

export async function listEventsByPlace(
  db: Executor,
  placeId: string,
): Promise<{ event_id: string; event_title: string; category_id: string; category_name: string }[]> {
  return queryAll(
    db,
    `SELECT ep.event_id AS event_id, i.title AS event_title,
            i.category_id AS category_id, c.name AS category_name
       FROM event_places ep
       JOIN lore_items i ON i.id = ep.event_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE ep.place_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [placeId],
  );
}

export const getEventsByPlace = listEventsByPlace;

export async function addEventPlace(
  db: DB,
  input: { eventId: string; placeId: string },
): Promise<void> {
  await db.transaction(async tx => {
    const event = await requireCard(tx, input.eventId, 'event');
    const place = await requireCard(tx, input.placeId, 'place');
    assertSameBook(event, place);
    const existing = await queryOne<{ event_id: string }>(
      tx,
      'SELECT event_id FROM event_places WHERE event_id = ? AND place_id = ?',
      [input.eventId, input.placeId],
    );
    if (existing) {
      throw new Error('该地点已关联此事件。');
    }
    await run(tx, 'INSERT INTO event_places (event_id, place_id) VALUES (?, ?)', [
      input.eventId,
      input.placeId,
    ]);
  });
}

export async function removeEventPlace(
  db: Executor,
  input: { eventId: string; placeId: string },
): Promise<void> {
  await run(db, 'DELETE FROM event_places WHERE event_id = ? AND place_id = ?', [
    input.eventId,
    input.placeId,
  ]);
}
