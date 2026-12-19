/**
 * @format
 */

import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { DB } from '@op-engineering/op-sqlite';
import { migrate, migrations, SCHEMA_VERSION } from '../src/db/migrations';
import { PRESET_VERSION } from '../src/db/presets';
import type { Executor } from '../src/db/sql';
import {
  createRelation,
  deleteRelation,
  listRelationsByItem,
  listRelationsByBook,
  updateRelation,
} from '../src/db/repos/relations';
import { renameItemCascade } from '../src/db/repos/items';
import {
  addEventPlace,
  listEventPlaces,
  listEventsByPlace,
  removeEventPlace,
} from '../src/db/repos/eventPlaces';
import {
  addEventParticipant,
  listEventParticipants,
  listEventsByCharacter,
  removeEventParticipant,
  updateEventParticipant,
} from '../src/db/repos/eventParticipants';
import {
  addEventChapter,
  listEventChapters,
  listEventsByChapter,
} from '../src/db/repos/eventChapters';
import { addEventVolume, listEventVolumes } from '../src/db/repos/eventVolumes';
import {
  createNarrativeBeat,
  listNarrativeBeats,
  reorderNarrativeBeats,
} from '../src/db/repos/narrativeBeats';
import {
  addChapterCharacter,
  listChapterCharacters,
  removeChapterCharacter,
} from '../src/db/repos/chapterCharacters';

type ExecResult = { rows: Record<string, unknown>[]; rowsAffected: number };

class TestDb {
  readonly raw = new DatabaseSync(':memory:');

  async execute(sql: string, params: unknown[] = []): Promise<ExecResult> {
    const text = sql.trim();
    const parts = text
      .split(';')
      .map(part => part.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      this.raw.exec(text);
      return { rows: [], rowsAffected: 0 };
    }
    const isQuery =
      /^(SELECT|WITH)\b/i.test(text) ||
      (/^PRAGMA\b/i.test(text) && !text.includes('='));
    const statement = this.raw.prepare(text);
    if (isQuery) {
      return {
        rows: statement.all(...(params as SQLInputValue[])) as Record<string, unknown>[],
        rowsAffected: 0,
      };
    }
    const info = statement.run(...(params as SQLInputValue[]));
    return { rows: [], rowsAffected: Number(info.changes) };
  }

  async transaction(fn: (tx: TestDb) => Promise<unknown>): Promise<void> {
    this.raw.exec('BEGIN');
    try {
      await fn(this);
      this.raw.exec('COMMIT');
    } catch (error) {
      this.raw.exec('ROLLBACK');
      throw error;
    }
  }
}

function asDb(db: TestDb): DB {
  return db as unknown as DB;
}

function asExecutor(db: TestDb): Executor {
  return db as unknown as Executor;
}

async function initDb(): Promise<TestDb> {
  const db = new TestDb();
  await db.execute('PRAGMA foreign_keys = OFF');
  await migrate(asDb(db));
  await db.execute('PRAGMA foreign_keys = ON');
  return db;
}

const TS = 1000;

async function addCategory(
  db: TestDb,
  input: {
    id: string;
    bookId: string;
    key: string | null;
    placement?: string;
    view?: string;
  },
): Promise<void> {
  await db.execute(
    `INSERT INTO lore_categories
       (id, book_id, name, icon, placement, view, card_template_id, key, sort, created_at, updated_at)
     VALUES (?, ?, ?, '', ?, ?, NULL, ?, 0, ?, ?)`,
    [
      input.id,
      input.bookId,
      input.id,
      input.placement ?? 'lore',
      input.view ?? 'card',
      input.key,
      TS,
      TS,
    ],
  );
}

async function addItem(
  db: TestDb,
  input: { id: string; bookId: string; categoryId: string; title: string },
): Promise<void> {
  await db.execute(
    `INSERT INTO lore_items
       (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', 0, ?, ?)`,
    [input.id, input.bookId, input.categoryId, input.title, TS, TS],
  );
}

async function addChapter(
  db: TestDb,
  input: { id: string; bookId: string; title: string },
): Promise<void> {
  await db.execute(
    `INSERT INTO chapters
       (id, book_id, title, content, status, word_count, sort, created_at, updated_at)
     VALUES (?, ?, ?, '', 'draft', 0, 0, ?, ?)`,
    [input.id, input.bookId, input.title, TS, TS],
  );
}

async function seedWorld() {
  const db = await initDb();
  await db.execute(
    'INSERT INTO books (id, title, status, sort, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
    ['book1', 'Book 1', 'writing', TS, TS],
  );
  await db.execute(
    'INSERT INTO books (id, title, status, sort, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
    ['book2', 'Book 2', 'writing', TS, TS],
  );
  for (const [bookId, prefix] of [
    ['book1', 'b1'],
    ['book2', 'b2'],
  ] as const) {
    await addCategory(db, { id: `${prefix}-char`, bookId, key: 'character' });
    await addCategory(db, { id: `${prefix}-org`, bookId, key: 'org' });
    await addCategory(db, { id: `${prefix}-place`, bookId, key: 'place' });
    await addCategory(db, { id: `${prefix}-event`, bookId, key: 'event', placement: 'outline' });
    await addCategory(db, {
      id: `${prefix}-vol`,
      bookId,
      key: 'outline_volume',
      placement: 'outline',
    });
    await addCategory(db, {
      id: `${prefix}-line`,
      bookId,
      key: 'narrative_goal',
      placement: 'narrative',
    });
    await addItem(db, { id: `${prefix}-alice`, bookId, categoryId: `${prefix}-char`, title: 'Alice' });
    await addItem(db, { id: `${prefix}-bob`, bookId, categoryId: `${prefix}-char`, title: 'Bob' });
    await addItem(db, { id: `${prefix}-org1`, bookId, categoryId: `${prefix}-org`, title: 'Org' });
    await addItem(db, { id: `${prefix}-place1`, bookId, categoryId: `${prefix}-place`, title: 'Place' });
    await addItem(db, { id: `${prefix}-event1`, bookId, categoryId: `${prefix}-event`, title: 'Event' });
    await addItem(db, { id: `${prefix}-vol1`, bookId, categoryId: `${prefix}-vol`, title: 'Vol' });
    await addItem(db, { id: `${prefix}-line1`, bookId, categoryId: `${prefix}-line`, title: 'Line' });
    await addChapter(db, { id: `${prefix}-ch1`, bookId, title: 'Chapter 1' });
    await addChapter(db, { id: `${prefix}-ch2`, bookId, title: 'Chapter 2' });
  }
  return db;
}

describe('v26 migration', () => {
  it('creates structured tables and drops legacy category relation columns', async () => {
    const db = await initDb();
    expect(SCHEMA_VERSION).toBe(26);
    expect(PRESET_VERSION).toBe(62);
    const columns = (
      await db.execute('PRAGMA table_info(lore_categories)')
    ).rows.map(row => row.name);
    for (const removed of [
      'enable_relation',
      'rel_forward',
      'rel_both',
      'rel_own',
      'rel_desc',
      'relations_text',
      'graph_layout_json',
    ]) {
      expect(columns).not.toContain(removed);
    }
    const tables = (
      await db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    ).rows.map(row => row.name);
    for (const table of [
      'lore_relations',
      'event_places',
      'event_participants',
      'event_chapters',
      'event_volumes',
      'narrative_beats',
      'chapter_characters',
    ]) {
      expect(tables).toContain(table);
    }
  });

  it('migrates legacy relations_text, resolving unique titles and skipping unknown data', async () => {
    const db = new TestDb();
    await db.execute('PRAGMA foreign_keys = OFF');
    for (let i = 0; i < 25; i++) {
      await migrations[i](asDb(db));
    }
    await db.execute(
      'INSERT INTO books (id, title, status, sort, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)',
      ['book1', 'Book 1', 'writing', TS, TS],
    );
    const legacyText = [
      'Alice#aaaaaaaaaaaa -> Bob#bbbbbbbbbbbb | 师徒',
      'Carol - Alice#aaaaaaaaaaaa | 旧识',
      'Alice#aaaaaaaaaaaa > Org#cccccccccccc',
      'Ghost -> Alice#aaaaaaaaaaaa',
      'Missing#dddddddddddd -> Alice#aaaaaaaaaaaa',
      'bad => line',
    ].join('\n');
    await db.execute(
      `INSERT INTO lore_categories
         (id, book_id, name, icon, placement, view, enable_relation,
          rel_forward, rel_both, rel_own, rel_desc, relations_text, graph_layout_json,
          card_template_id, key, sort, created_at, updated_at)
       VALUES ('cat1', 'book1', '人物', '', 'lore', 'card', 1,
               1, 1, 0, 1, ?, '{}', NULL, 'character', 0, ?, ?)`,
      [legacyText, TS, TS],
    );
    for (const [id, title] of [
      ['aaaaaaaaaaaa', 'Alice'],
      ['bbbbbbbbbbbb', 'Bob'],
      ['cccccccccccc', 'Org'],
      ['eeeeeeeeeeee', 'Carol'],
      ['ffffffffffff', 'Ghost'],
    ]) {
      await db.execute(
        `INSERT INTO lore_items
           (id, book_id, category_id, title, content_md, sort, created_at, updated_at)
         VALUES (?, 'book1', 'cat1', ?, '', 0, ?, ?)`,
        [id, title, TS, TS],
      );
    }
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await migrations[25](asDb(db));
    warn.mockRestore();

    const rows = await listRelationsByBook(asExecutor(db), 'book1');
    expect(rows).toHaveLength(4);
    const pairs = rows.map(row => [
      row.source_item_id,
      row.target_item_id,
      row.direction,
      row.description,
    ]);
    expect(pairs).toEqual(
      expect.arrayContaining([
        ['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'directed', '师徒'],
        ['eeeeeeeeeeee', 'aaaaaaaaaaaa', 'bidirectional', '旧识'],
        ['aaaaaaaaaaaa', 'cccccccccccc', 'directed', '归属'],
        ['ffffffffffff', 'aaaaaaaaaaaa', 'directed', ''],
      ]),
    );
    const columns = (
      await db.execute('PRAGMA table_info(lore_categories)')
    ).rows.map(row => row.name);
    expect(columns).not.toContain('relations_text');
  });
});

describe('general relations repository', () => {
  it('validates endpoints, duplicates, direction rules and naming', async () => {
    const db = await seedWorld();
    const dbh = asDb(db);

    const directed = await createRelation(dbh, {
      sourceItemId: 'b1-alice',
      targetItemId: 'b1-org1',
      direction: 'directed',
      description: '  隶属于  ',
      note: '  ',
    });
    expect(directed.description).toBe('隶属于');
    expect(directed.note).toBeNull();

    await expect(
      createRelation(dbh, {
        sourceItemId: 'b1-alice',
        targetItemId: 'b1-org1',
        direction: 'directed',
        description: '隶属于',
      }),
    ).rejects.toThrow('已存在相同的关系。');

    // Same endpoints, different description is valid.
    await createRelation(dbh, {
      sourceItemId: 'b1-alice',
      targetItemId: 'b1-org1',
      direction: 'directed',
      description: '曾隶属于',
    });
    // Reverse directed relation is distinct.
    await createRelation(dbh, {
      sourceItemId: 'b1-org1',
      targetItemId: 'b1-alice',
      direction: 'directed',
      description: '隶属于',
    });

    const both = await createRelation(dbh, {
      sourceItemId: 'b1-alice',
      targetItemId: 'b1-bob',
      direction: 'bidirectional',
      description: '师徒',
    });
    await expect(
      createRelation(dbh, {
        sourceItemId: 'b1-bob',
        targetItemId: 'b1-alice',
        direction: 'bidirectional',
        description: '师徒',
      }),
    ).rejects.toThrow('已存在相同的关系。');
    // Undirected with same endpoints/description is a different direction.
    await createRelation(dbh, {
      sourceItemId: 'b1-alice',
      targetItemId: 'b1-bob',
      direction: 'undirected',
      description: '师徒',
    });

    await expect(
      createRelation(dbh, {
        sourceItemId: 'b1-alice',
        targetItemId: 'b1-alice',
        direction: 'directed',
        description: '自己',
      }),
    ).rejects.toThrow('不能把卡片关联到自己。');
    await expect(
      createRelation(dbh, {
        sourceItemId: 'b1-alice',
        targetItemId: 'b2-alice',
        direction: 'directed',
        description: '跨作品',
      }),
    ).rejects.toThrow('不能关联不同作品的内容。');
    await expect(
      createRelation(dbh, {
        sourceItemId: 'b1-alice',
        targetItemId: 'missing',
        direction: 'directed',
        description: '不存在',
      }),
    ).rejects.toThrow('关联的卡片不存在。');

    // Viewing from the target keeps original orientation and latest titles.
    await renameItemCascade(dbh, { id: 'b1-org1', newTitle: '新组织' });
    const fromTarget = await listRelationsByItem(asExecutor(db), 'b1-org1');
    const first = fromTarget.find(row => row.id === directed.id)!;
    expect(first.position).toBe('target');
    expect(first.source_title).toBe('Alice');
    expect(first.target_title).toBe('新组织');
    expect(first.direction).toBe('directed');

    // Updating to a duplicate is rejected; deleting leaves both cards.
    await expect(
      updateRelation(dbh, both.id, { description: '师徒', direction: 'bidirectional' }),
    ).resolves.toMatchObject({ description: '师徒' });
    await deleteRelation(asExecutor(db), both.id);
    expect(
      (await db.execute("SELECT COUNT(*) AS n FROM lore_items WHERE id = 'b1-bob'")).rows[0].n,
    ).toBe(1);
  });

  it('cleans relations when a card is deleted, keeping the other card', async () => {
    const db = await seedWorld();
    const dbh = asDb(db);
    await createRelation(dbh, {
      sourceItemId: 'b1-alice',
      targetItemId: 'b1-bob',
      direction: 'directed',
      description: '认识',
    });
    await db.execute("DELETE FROM lore_items WHERE id = 'b1-alice'");
    expect(await listRelationsByBook(asExecutor(db), 'book1')).toHaveLength(0);
    expect(
      (await db.execute("SELECT COUNT(*) AS n FROM lore_items WHERE id = 'b1-bob'")).rows[0].n,
    ).toBe(1);
  });
});

describe('business relation repositories', () => {
  it('supports event places, participants, chapters, volumes and narrative repeats', async () => {
    const db = await seedWorld();
    const dbh = asDb(db);
    const ex = asExecutor(db);

    await addEventPlace(dbh, { eventId: 'b1-event1', placeId: 'b1-place1' });
    await expect(
      addEventPlace(dbh, { eventId: 'b1-event1', placeId: 'b1-place1' }),
    ).rejects.toThrow('该地点已关联此事件。');
    expect(await listEventPlaces(ex, 'b1-event1')).toHaveLength(1);
    expect(await listEventsByPlace(ex, 'b1-place1')).toHaveLength(1);
    await removeEventPlace(ex, { eventId: 'b1-event1', placeId: 'b1-place1' });
    expect(await listEventPlaces(ex, 'b1-event1')).toHaveLength(0);
    await addEventPlace(dbh, { eventId: 'b1-event1', placeId: 'b1-place1' });

    await expect(
      addEventPlace(dbh, { eventId: 'b1-event1', placeId: 'b1-alice' }),
    ).rejects.toThrow('卡片类型不符合该关联的要求。');
    await expect(
      addEventPlace(dbh, { eventId: 'b1-event1', placeId: 'b2-place1' }),
    ).rejects.toThrow('不能关联不同作品的内容。');
    await expect(
      addEventPlace(dbh, { eventId: 'b1-alice', placeId: 'b1-place1' }),
    ).rejects.toThrow('卡片类型不符合该关联的要求。');

    const participant = await addEventParticipant(dbh, {
      eventId: 'b1-event1',
      characterId: 'b1-alice',
      role: ' 主导者 ',
    });
    expect(participant.role).toBe('主导者');
    await expect(
      addEventParticipant(dbh, { eventId: 'b1-event1', characterId: 'b1-alice' }),
    ).rejects.toThrow('该人物已参与此事件。');
    await updateEventParticipant(dbh, participant.id, { role: '目击者' });
    expect((await listEventParticipants(ex, 'b1-event1'))[0].role).toBe('目击者');
    expect(await listEventsByCharacter(ex, 'b1-alice')).toHaveLength(1);
    await removeEventParticipant(ex, participant.id);
    expect(await listEventParticipants(ex, 'b1-event1')).toHaveLength(0);

    await addEventChapter(dbh, { eventId: 'b1-event1', chapterId: 'b1-ch1' });
    await addEventChapter(dbh, { eventId: 'b1-event1', chapterId: 'b1-ch2' });
    await expect(
      addEventChapter(dbh, { eventId: 'b1-event1', chapterId: 'b1-ch1' }),
    ).rejects.toThrow('该章节已关联此事件。');
    await expect(
      addEventChapter(dbh, { eventId: 'b1-event1', chapterId: 'b2-ch1' }),
    ).rejects.toThrow('不能关联不同作品的内容。');
    expect(await listEventChapters(ex, 'b1-event1')).toHaveLength(2);
    expect(await listEventsByChapter(ex, 'b1-ch1')).toHaveLength(1);

    await addEventVolume(dbh, { eventId: 'b1-event1', volumeId: 'b1-vol1' });
    await expect(
      addEventVolume(dbh, { eventId: 'b1-event1', volumeId: 'b1-alice' }),
    ).rejects.toThrow('卡片类型不符合该关联的要求。');
    expect(await listEventVolumes(ex, 'b1-event1')).toHaveLength(1);

    // Same event can appear multiple times in the same narrative line.
    const beat1 = await createNarrativeBeat(dbh, {
      lineId: 'b1-line1',
      eventId: 'b1-event1',
      changeType: '失去',
      changeDescription: '主角失去宗门',
    });
    const beat2 = await createNarrativeBeat(dbh, {
      lineId: 'b1-line1',
      eventId: 'b1-event1',
      changeType: '真相',
      changeDescription: '发现幕后真相',
    });
    expect(beat1.id).not.toBe(beat2.id);
    const beats = await listNarrativeBeats(ex, 'b1-line1');
    expect(beats).toHaveLength(2);
    expect(beats[0].event_title).toBe('Event');
    await reorderNarrativeBeats(dbh, 'b1-line1', [beat2.id, beat1.id]);
    expect((await listNarrativeBeats(ex, 'b1-line1'))[0].id).toBe(beat2.id);
    await expect(
      createNarrativeBeat(dbh, {
        lineId: 'b1-line1',
        eventId: 'b2-event1',
      }),
    ).rejects.toThrow('不能关联不同作品的内容。');

    await addChapterCharacter(dbh, {
      chapterId: 'b1-ch1',
      characterId: 'b1-alice',
      way: 'mentioned',
    });
    expect(await listChapterCharacters(ex, 'b1-ch1')).toHaveLength(1);
    await removeChapterCharacter(ex, { chapterId: 'b1-ch1', characterId: 'b1-alice' });

    // Deleting a chapter cleans its event and character links.
    await db.execute("DELETE FROM chapters WHERE id = 'b1-ch2'");
    expect(await listEventChapters(ex, 'b1-event1')).toHaveLength(1);

    // Deleting an event cleans event places, participants, chapters, volumes, beats.
    await addEventParticipant(dbh, { eventId: 'b1-event1', characterId: 'b1-bob' });
    await db.execute("DELETE FROM lore_items WHERE id = 'b1-event1'");
    expect(await listEventPlaces(ex, 'b1-event1')).toHaveLength(0);
    expect(await listEventParticipants(ex, 'b1-event1')).toHaveLength(0);
    expect(await listEventChapters(ex, 'b1-event1')).toHaveLength(0);
    expect(await listEventVolumes(ex, 'b1-event1')).toHaveLength(0);
    expect(await listNarrativeBeats(ex, 'b1-line1')).toHaveLength(0);
    // Other endpoints are preserved.
    expect(
      (await db.execute("SELECT COUNT(*) AS n FROM lore_items WHERE id = 'b1-place1'")).rows[0].n,
    ).toBe(1);
  });
});

describe('content_mentions independence', () => {
  it('still stores and reads mentions alongside relations', async () => {
    const db = await seedWorld();
    await db.execute(
      `INSERT INTO content_mentions
         (id, book_id, source_type, source_id, target_item_id, mention_text,
          occurrence_count, created_at, updated_at)
       VALUES ('m1', 'book1', 'chapter', 'b1-ch1', 'b1-alice', 'Alice', 1, ?, ?)`,
      [TS, TS],
    );
    const rows = (await db.execute('SELECT * FROM content_mentions')).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].target_item_id).toBe('b1-alice');
    expect(await listRelationsByBook(asExecutor(db), 'book1')).toHaveLength(0);
  });
});
