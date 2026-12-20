import { open, type DB } from '@op-engineering/op-sqlite';
import { migrate } from './migrations';
import { PRESET_VERSION } from './presets';
import { SETTING_PRESETS_VERSION } from './repos/settings';
import { seed, SEED_EXPECTED } from './seed';

const DB_NAME = 'moxia.sqlite';

let db: DB | null = null;
let dbPromise: Promise<DB> | null = null;

async function logBootStats(instance: DB): Promise<void> {
  const version = (await instance.execute('PRAGMA user_version')).rows[0]?.user_version;
  const tables = [
    'books',
    'chapters',
    'chapter_snapshots',
    'md_templates',
    'presets',
    'lore_categories',
    'lore_items',
    'lore_relations',
    'ai_configs',
    'ai_sessions',
    'content_mentions',
  ];

  const counts: Record<string, number> = {};
  for (const table of tables) {
    const res = await instance.execute(`SELECT COUNT(*) AS n FROM ${table}`);
    counts[table] = Number(res.rows[0]?.n ?? 0);
  }

  console.log(
    `[Moxia] user_version=${version} ` +
      `categories=${counts.lore_categories}/${SEED_EXPECTED.categories} ` +
      `templates=${counts.md_templates}/${SEED_EXPECTED.templates}`,
  );
  console.log('[Moxia] table counts', counts);
}

/**
 * Development-stage policy: the latest preset structure is the only source of
 * truth. When `PRESET_VERSION` changes, wipe all book/scene/template data and
 * re-seed instead of backfilling. AI provider configs (API keys) are kept.
 */
async function syncPresetData(instance: DB): Promise<void> {
  const row = (
    await instance.execute('SELECT value FROM app_settings WHERE key = ?', [
      SETTING_PRESETS_VERSION,
    ])
  ).rows[0] as { value?: string } | undefined;
  const current = row?.value ? Number(row.value) : null;
  if (current === PRESET_VERSION) {
    return;
  }

  console.log(
    `[Moxia] preset structure ${current ?? 'none'} -> ${PRESET_VERSION}: clearing user data`,
  );
  await instance.execute('PRAGMA foreign_keys = OFF');
  try {
    await instance.transaction(async tx => {
      for (const table of [
        'ai_book_memory',
        'content_mentions',
        'chapter_characters',
        'narrative_beats',
        'event_volumes',
        'event_chapters',
        'event_participants',
        'event_places',
        'lore_relations',
        'ai_traces',
        'ai_messages',
        'ai_sessions',
        'presets',
        'chapter_snapshots',
        'chapters',
        'lore_items',
        'lore_categories',
        'md_templates',
        'books',
      ]) {
        await tx.execute(`DELETE FROM ${table}`);
      }
      await tx.execute(
        `INSERT INTO app_settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [SETTING_PRESETS_VERSION, String(PRESET_VERSION)],
      );
      await tx.execute("DELETE FROM app_settings WHERE key = 'currentBookId'");
    });
  } finally {
    await instance.execute('PRAGMA foreign_keys = ON');
  }
}

/**
 * Whether `ai_sessions` has the columns a current build expects. A dev DB
 * touched by an obsolete build can be stuck at a `user_version` that already
 * skipped a migration, leaving INSERTs failing. Detecting a missing column lets
 * boot rebuild from scratch instead of crashing later.
 */
async function hasRequiredSessionColumns(instance: DB): Promise<boolean> {
  const required = ['baseline_at', 'stage_key'];
  try {
    const res = await instance.execute('PRAGMA table_info(ai_sessions)');
    const names = new Set(
      (res.rows ?? []).map((row: { name?: string }) => row.name),
    );
    return required.every(name => names.has(name));
  } catch {
    return true; // Table not there yet (fresh DB) — migrate will create it.
  }
}

async function openAndInit(): Promise<DB> {
  let instance = open({ name: DB_NAME, location: 'default' });
  // Rebuild if the schema drifted (stale user_version skipped a column add).
  if (!(await hasRequiredSessionColumns(instance))) {
    console.log('[Moxia] stale schema detected; recreating database');
    try {
      instance.close();
    } catch {
      // ignore
    }
    try {
      instance.delete();
    } catch {
      // ignore
    }
    instance = open({ name: DB_NAME, location: 'default' });
  }
  await instance.execute('PRAGMA journal_mode = WAL');
  // Migrations may rebuild tables with foreign-key references; enforcing FKs
  // mid-migration would block drops. Re-enable before seeding.
  await instance.execute('PRAGMA foreign_keys = OFF');
  await migrate(instance);
  await instance.execute('PRAGMA foreign_keys = ON');
  await syncPresetData(instance);
  await seed(instance);
  if (__DEV__) {
    await logBootStats(instance);
  }
  return instance;
}

/**
 * Single shared DB connection. Opens once, applies PRAGMAs, runs pending
 * migrations, resets stale preset data and seeds presets on every cold start
 * (seeding itself is idempotent).
 */
export function getDb(): Promise<DB> {
  if (db) {
    return Promise.resolve(db);
  }

  dbPromise ??= openAndInit()
    .then(instance => {
      db = instance;
      return instance;
    })
    .catch((error) => {
      dbPromise = null;
      throw error;
    });

  return dbPromise;
}

/**
 * Drop the current connection and delete the database file (BootGate "clear
 * data" action). The next `getDb()` rebuilds schema + seed from scratch.
 */
export function resetDb(): void {
  if (db) {
    try {
      db.close();
    } catch {
      // ignore
    }
    try {
      db.delete();
    } catch {
      // ignore
    }
    db = null;
  }
  dbPromise = null;
}
