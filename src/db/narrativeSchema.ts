import type { DB } from '@op-engineering/op-sqlite';

// Only application-confirmed positions belong to event_details. Chapter links
// remain plans until an explicit confirmation is made.
const event = (id: string) => `EXISTS (SELECT 1 FROM lore_items i JOIN lore_categories c ON c.id = i.category_id WHERE i.id = ${id} AND c.key = 'event' AND c.book_id = i.book_id)`;
const line = (id: string) => `EXISTS (SELECT 1 FROM lore_items i JOIN lore_categories c ON c.id = i.category_id WHERE i.id = ${id} AND c.placement = 'narrative' AND c.book_id = i.book_id)`;
const same = (a: string, b: string, table = 'lore_items') =>
  `EXISTS (SELECT 1 FROM ${table} a JOIN lore_items b ON b.book_id = a.book_id WHERE a.id = ${a} AND b.id = ${b})`;
const chapterLink = (id: string, chapter: string) =>
  `EXISTS (SELECT 1 FROM event_chapters ec JOIN chapters ch ON ch.id = ec.chapter_id JOIN lore_items i ON i.id = ec.event_id AND i.book_id = ch.book_id WHERE ec.event_id = ${id} AND ec.chapter_id = ${chapter})`;
const ordered = (a: string, b: string) =>
  `EXISTS (SELECT 1 FROM chapters a JOIN chapters b ON b.book_id = a.book_id WHERE a.id = ${a} AND b.id = ${b} AND (a.sort, a.created_at, a.id) <= (b.sort, b.created_at, b.id))`;

const guards: Record<string, string> = {
  event_chapters: `${event('NEW.event_id')} AND ${same('NEW.chapter_id', 'NEW.event_id', 'chapters')}`,
  narrative_beats: `${line('NEW.line_id')} AND ${event('NEW.event_id')} AND ${same('NEW.line_id', 'NEW.event_id')}`,
  narrative_subjects: `${line('NEW.line_id')} AND NEW.line_id <> NEW.item_id AND ${same('NEW.line_id', 'NEW.item_id')}`,
  event_places: `${event('NEW.event_id')} AND ${same('NEW.event_id', 'NEW.place_id')} AND EXISTS (SELECT 1 FROM lore_items i JOIN lore_categories c ON c.id = i.category_id WHERE i.id = NEW.place_id AND c.key = 'place')`,
  event_participants: `${event('NEW.event_id')} AND ${same('NEW.event_id', 'NEW.character_id')} AND EXISTS (SELECT 1 FROM lore_items i JOIN lore_categories c ON c.id = i.category_id WHERE i.id = NEW.character_id AND c.key = 'character')`,
  chapter_characters: `${same('NEW.chapter_id', 'NEW.character_id', 'chapters')} AND EXISTS (SELECT 1 FROM lore_items i JOIN lore_categories c ON c.id = i.category_id WHERE i.id = NEW.character_id AND c.key = 'character')`,
  lore_relations: same('NEW.source_item_id', 'NEW.target_item_id'),
  narrative_details: line('NEW.line_id'),
  event_details: `${event('NEW.event_id')}
    AND (NEW.started_chapter_id IS NULL OR ${chapterLink('NEW.event_id', 'NEW.started_chapter_id')})
    AND (NEW.completed_chapter_id IS NULL OR ${chapterLink('NEW.event_id', 'NEW.completed_chapter_id')})
    AND (NEW.completed_chapter_id IS NULL OR ${ordered('NEW.started_chapter_id', 'NEW.completed_chapter_id')})`,
};

export async function migrateNarrative(db: DB): Promise<void> {
  await db.transaction(async tx => {
    await tx.execute(`
      CREATE TABLE event_details (
        event_id TEXT PRIMARY KEY REFERENCES lore_items(id) ON DELETE CASCADE,
        story_status TEXT NOT NULL DEFAULT 'not_started' CHECK (story_status IN ('not_started', 'in_progress', 'completed')),
        started_chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
        completed_chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
        CHECK ((story_status = 'not_started' AND started_chapter_id IS NULL AND completed_chapter_id IS NULL)
          OR (story_status = 'in_progress' AND started_chapter_id IS NOT NULL AND completed_chapter_id IS NULL)
          OR (story_status = 'completed' AND started_chapter_id IS NOT NULL AND completed_chapter_id IS NOT NULL))
      );
      CREATE INDEX idx_event_details_started ON event_details(started_chapter_id);
      CREATE INDEX idx_event_details_completed ON event_details(completed_chapter_id);
      CREATE TABLE narrative_details (
        line_id TEXT PRIMARY KEY REFERENCES lore_items(id) ON DELETE CASCADE,
        initial_state TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE narrative_subjects (
        line_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (line_id, item_id), CHECK (line_id <> item_id)
      );
      CREATE INDEX idx_narrative_subjects_item ON narrative_subjects(item_id);
      ALTER TABLE narrative_beats ADD COLUMN state_before TEXT NOT NULL DEFAULT '';
      ALTER TABLE narrative_beats ADD COLUMN state_after TEXT NOT NULL DEFAULT '';
      CREATE TABLE narrative_beat_revisions (
        id TEXT PRIMARY KEY,
        beat_id TEXT NOT NULL REFERENCES narrative_beats(id) ON DELETE CASCADE,
        previous_state_after TEXT NOT NULL,
        state_after TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_narrative_beat_revisions ON narrative_beat_revisions(beat_id, created_at);
    `);

    await tx.execute('CREATE UNIQUE INDEX idx_narrative_beats_pair ON narrative_beats(line_id, event_id)');

    for (const [table, predicate] of Object.entries(guards)) {
      for (const operation of ['INSERT', 'UPDATE']) {
        await tx.execute(`CREATE TRIGGER guard_${table}_${operation.toLowerCase()} BEFORE ${operation} ON ${table}
          WHEN NOT (${predicate}) BEGIN SELECT RAISE(ABORT, 'Invalid narrative association'); END`);
      }
    }
    await tx.execute(`
      CREATE TRIGGER create_event_details AFTER INSERT ON lore_items
      WHEN EXISTS (SELECT 1 FROM lore_categories WHERE id = NEW.category_id AND key = 'event')
      BEGIN INSERT INTO event_details(event_id) VALUES (NEW.id); END;
      CREATE TRIGGER create_narrative_details AFTER INSERT ON lore_items
      WHEN EXISTS (SELECT 1 FROM lore_categories WHERE id = NEW.category_id AND placement = 'narrative')
      BEGIN INSERT INTO narrative_details(line_id) VALUES (NEW.id); END;
      CREATE TRIGGER guard_item_category_insert BEFORE INSERT ON lore_items
      WHEN NOT EXISTS (SELECT 1 FROM lore_categories WHERE id = NEW.category_id AND book_id = NEW.book_id)
      BEGIN SELECT RAISE(ABORT, 'Category belongs to another book'); END;
      CREATE TRIGGER guard_item_identity BEFORE UPDATE OF book_id, category_id ON lore_items
      WHEN NEW.book_id <> OLD.book_id OR NEW.category_id <> OLD.category_id
      BEGIN SELECT RAISE(ABORT, 'Card identity cannot change'); END;
      CREATE TRIGGER guard_category_identity BEFORE UPDATE OF book_id, key, placement ON lore_categories
      WHEN (NEW.book_id IS NOT OLD.book_id OR NEW.key IS NOT OLD.key OR NEW.placement <> OLD.placement)
        AND EXISTS (SELECT 1 FROM lore_items WHERE category_id = OLD.id)
      BEGIN SELECT RAISE(ABORT, 'Category identity cannot change'); END;
      CREATE TRIGGER guard_chapter_book BEFORE UPDATE OF book_id ON chapters
      WHEN NEW.book_id <> OLD.book_id BEGIN SELECT RAISE(ABORT, 'Chapter book cannot change'); END;
      CREATE TRIGGER guard_event_detail_transition BEFORE UPDATE ON event_details
      WHEN NEW.event_id <> OLD.event_id OR NOT (
        (NEW.story_status = OLD.story_status AND NEW.started_chapter_id IS OLD.started_chapter_id
          AND NEW.completed_chapter_id IS OLD.completed_chapter_id)
        OR (OLD.story_status = 'not_started' AND NEW.story_status = 'in_progress')
        OR (OLD.story_status = 'in_progress' AND NEW.story_status = 'completed'
          AND NEW.started_chapter_id IS OLD.started_chapter_id)
        OR (OLD.story_status = 'completed' AND NEW.story_status = 'in_progress'
          AND NEW.started_chapter_id IS OLD.started_chapter_id)
        OR (OLD.story_status IN ('in_progress', 'completed') AND NEW.story_status = 'not_started'))
      BEGIN SELECT RAISE(ABORT, 'Invalid event status transition'); END;
      CREATE TRIGGER guard_event_detail_initial BEFORE INSERT ON event_details
      WHEN NEW.story_status <> 'not_started'
      BEGIN SELECT RAISE(ABORT, 'Event must start as not_started'); END;
      CREATE TRIGGER guard_event_link_identity BEFORE UPDATE OF event_id, chapter_id ON event_chapters
      WHEN NEW.event_id <> OLD.event_id OR NEW.chapter_id <> OLD.chapter_id
      BEGIN SELECT RAISE(ABORT, 'Remove the old chapter link first'); END;
      CREATE TRIGGER guard_narrative_detail_identity BEFORE UPDATE OF line_id ON narrative_details
      WHEN NEW.line_id <> OLD.line_id BEGIN SELECT RAISE(ABORT, 'Line identity cannot change'); END;
      CREATE TRIGGER clear_unlinked_event_position BEFORE DELETE ON event_chapters
      WHEN EXISTS (SELECT 1 FROM lore_items WHERE id = OLD.event_id)
      BEGIN
        UPDATE event_details SET story_status = 'not_started', started_chapter_id = NULL, completed_chapter_id = NULL
          WHERE event_id = OLD.event_id AND started_chapter_id = OLD.chapter_id;
        UPDATE event_details SET story_status = 'in_progress', completed_chapter_id = NULL
          WHERE event_id = OLD.event_id AND completed_chapter_id = OLD.chapter_id;
      END;
      CREATE TRIGGER clear_deleted_chapter_position BEFORE DELETE ON chapters
      BEGIN
        UPDATE event_details SET story_status = 'not_started', started_chapter_id = NULL, completed_chapter_id = NULL
          WHERE started_chapter_id = OLD.id;
        UPDATE event_details SET story_status = 'in_progress', completed_chapter_id = NULL
          WHERE completed_chapter_id = OLD.id;
      END;
    `);
    for (const operation of ['INSERT', 'UPDATE OF volume_id']) {
      await tx.execute(`CREATE TRIGGER guard_volume_${operation === 'INSERT' ? 'insert' : 'update'}
        BEFORE ${operation} ON chapters WHEN NEW.volume_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM lore_items i JOIN lore_categories c ON c.id = i.category_id
          WHERE i.id = NEW.volume_id AND i.book_id = NEW.book_id AND c.book_id = NEW.book_id AND c.key = 'outline_volume')
        BEGIN SELECT RAISE(ABORT, 'Invalid volume'); END`);
    }
  });
}
