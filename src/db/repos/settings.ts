import type { DB } from '@op-engineering/op-sqlite';
import { queryOne, run } from '../sql';

export const SETTING_CURRENT_BOOK = 'currentBookId';

/** Key/value app settings (repos keep SQL out of the UI layer). */
export async function getSetting(db: DB, key: string): Promise<string | null> {
  const row = await queryOne<{ value: string }>(
    db,
    'SELECT value FROM app_settings WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setSetting(db: DB, key: string, value: string): Promise<void> {
  await run(
    db,
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

export async function deleteSetting(db: DB, key: string): Promise<void> {
  await run(db, 'DELETE FROM app_settings WHERE key = ?', [key]);
}

export async function getCurrentBookId(db: DB): Promise<string | null> {
  return getSetting(db, SETTING_CURRENT_BOOK);
}

export async function setCurrentBookId(db: DB, bookId: string | null): Promise<void> {
  if (bookId) {
    await setSetting(db, SETTING_CURRENT_BOOK, bookId);
  } else {
    await deleteSetting(db, SETTING_CURRENT_BOOK);
  }
}
