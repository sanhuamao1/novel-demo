import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run, type Executor } from '../sql';
import type { EventParticipantRow, EventParticipantView } from '../types';
import { assertSameBook, requireCard } from './relations';

export async function listEventParticipants(
  db: Executor,
  eventId: string,
): Promise<EventParticipantView[]> {
  return queryAll<EventParticipantView>(
    db,
    `SELECT p.*,
            i.title AS character_title, i.category_id AS category_id,
            c.name AS category_name
       FROM event_participants p
       JOIN lore_items i ON i.id = p.character_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE p.event_id = ?
      ORDER BY p.sort ASC, p.created_at ASC`,
    [eventId],
  );
}

export const getEventParticipants = listEventParticipants;

export async function listEventsByCharacter(
  db: Executor,
  characterId: string,
): Promise<
  {
    event_id: string;
    event_title: string;
    category_id: string;
    category_name: string;
    role: string;
  }[]
> {
  return queryAll(
    db,
    `SELECT p.event_id AS event_id, i.title AS event_title,
            i.category_id AS category_id, c.name AS category_name, p.role AS role
       FROM event_participants p
       JOIN lore_items i ON i.id = p.event_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE p.character_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [characterId],
  );
}

export const getEventsByCharacter = listEventsByCharacter;

export async function addEventParticipant(
  db: DB,
  input: { eventId: string; characterId: string; role?: string },
): Promise<EventParticipantRow> {
  let created: EventParticipantRow | null = null;
  await db.transaction(async tx => {
    const event = await requireCard(tx, input.eventId, 'event');
    const character = await requireCard(tx, input.characterId, 'character');
    assertSameBook(event, character);
    const existing = await queryOne<{ id: string }>(
      tx,
      'SELECT id FROM event_participants WHERE event_id = ? AND character_id = ?',
      [input.eventId, input.characterId],
    );
    if (existing) {
      throw new Error('该人物已参与此事件。');
    }
    const id = makeId();
    const ts = now();
    const role = (input.role ?? '').trim();
    const sort = await nextSort(tx, 'event_participants', 'event_id = ?', [input.eventId]);
    await run(
      tx,
      `INSERT INTO event_participants
         (id, event_id, character_id, role, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, input.eventId, input.characterId, role, sort, ts, ts],
    );
    created = {
      id,
      event_id: input.eventId,
      character_id: input.characterId,
      role,
      sort,
      created_at: ts,
      updated_at: ts,
    };
  });
  if (!created) {
    throw new Error('添加参与人物失败。');
  }
  return created;
}

export async function updateEventParticipant(
  db: DB,
  id: string,
  patch: { role?: string; characterId?: string },
): Promise<void> {
  await db.transaction(async tx => {
    const existing = await queryOne<EventParticipantRow>(
      tx,
      'SELECT * FROM event_participants WHERE id = ?',
      [id],
    );
    if (!existing) {
      throw new Error('参与记录不存在。');
    }
    const characterId = patch.characterId ?? existing.character_id;
    if (characterId !== existing.character_id) {
      const event = await requireCard(tx, existing.event_id, 'event');
      const character = await requireCard(tx, characterId, 'character');
      assertSameBook(event, character);
      const duplicate = await queryOne<{ id: string }>(
        tx,
        `SELECT id FROM event_participants
          WHERE event_id = ? AND character_id = ? AND id <> ?`,
        [existing.event_id, characterId, id],
      );
      if (duplicate) {
        throw new Error('该人物已参与此事件。');
      }
    }
    const role = patch.role !== undefined ? patch.role.trim() : existing.role;
    await run(
      tx,
      'UPDATE event_participants SET character_id = ?, role = ?, updated_at = ? WHERE id = ?',
      [characterId, role, now(), id],
    );
  });
}

export async function removeEventParticipant(db: Executor, id: string): Promise<void> {
  await run(db, 'DELETE FROM event_participants WHERE id = ?', [id]);
}
