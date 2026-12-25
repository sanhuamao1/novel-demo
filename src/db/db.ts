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

/** Record the seeded preset version without clearing user data. */
async function syncPresetData(instance: DB): Promise<void> {
  await instance.execute(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [SETTING_PRESETS_VERSION, String(PRESET_VERSION)],
  );
}

/**
 * Whether `ai_sessions` has the columns a current build expects. A dev DB
 * touched by an obsolete build can be stuck at a `user_version` that already
 * skipped a migration, leaving INSERTs failing. Report the error so the user
 * can choose whether to rebuild.
 */
async function hasRequiredSessionColumns(instance: DB): Promise<boolean> {
  const required = ['baseline_at', 'stage_key'];
  try {
    const res = await instance.execute('PRAGMA table_info(ai_sessions)');
    const names = new Set(
      (res.rows ?? []).map((row: { name?: string }) => row.name),
    );
    return names.size === 0 || required.every(name => names.has(name));
  } catch {
    return true; // Table not there yet (fresh DB) — migrate will create it.
  }
}

async function openAndInit(): Promise<DB> {
  const instance = open({ name: DB_NAME, location: 'default' });
  if (!(await hasRequiredSessionColumns(instance))) {
    instance.close();
    throw new Error('数据库结构异常。请在确认数据可清除后重建数据库。');
  }
  try {
    await instance.execute('PRAGMA journal_mode = WAL');
    // Historical migrations may rebuild referenced tables.
    await instance.execute('PRAGMA foreign_keys = OFF');
    await migrate(instance);
    await instance.execute('PRAGMA foreign_keys = ON');
    await seed(instance);
    await syncPresetData(instance);
    if (__DEV__) {
      await logBootStats(instance);
    }
    return instance;
  } catch (error) {
    try { instance.close(); } catch { /* already closed */ }
    throw error;
  }
}

/**
 * Single shared DB connection. Opens once, applies PRAGMAs, runs pending
 * migrations and seeds presets on every cold start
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
  const instance = db ?? open({ name: DB_NAME, location: 'default' });
  instance.close();
  instance.delete();
  db = null;
  dbPromise = null;
}
