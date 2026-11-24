import { open, type DB } from '@op-engineering/op-sqlite';
import { migrate } from './migrations';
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
    'scenes',
    'lore_categories',
    'lore_items',
    'ai_configs',
    'ai_sessions',
  ];

  const counts: Record<string, number> = {};
  for (const table of tables) {
    const res = await instance.execute(`SELECT COUNT(*) AS n FROM ${table}`);
    counts[table] = Number(res.rows[0]?.n ?? 0);
  }

  console.log(
    `[Moxia] user_version=${version} ` +
      `categories=${counts.lore_categories}/${SEED_EXPECTED.categories} ` +
      `skeletons+prompts=${counts.md_templates}/${SEED_EXPECTED.skeletons + SEED_EXPECTED.prompts} ` +
      `scenes=${counts.scenes}/${SEED_EXPECTED.scenes}`,
  );
  console.log('[Moxia] table counts', counts);
}

/**
 * Single shared DB connection. Opens once, applies PRAGMAs, runs pending
 * migrations and seeds preset data on every cold start (idempotent).
 */
export function getDb(): Promise<DB> {
  if (db) {
    return Promise.resolve(db);
  }

  dbPromise ??= (async () => {
    const instance = open({ name: DB_NAME, location: 'default' });
    await instance.execute('PRAGMA journal_mode = WAL');
    await instance.execute('PRAGMA foreign_keys = ON');
    await migrate(instance);
    await seed(instance);
    await logBootStats(instance);
    db = instance;
    return instance;
  })().catch((error) => {
    dbPromise = null;
    throw error;
  });

  return dbPromise;
}

export function getDbSync(): DB | null {
  return db;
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
