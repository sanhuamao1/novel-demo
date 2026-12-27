import type { DB } from '@op-engineering/op-sqlite';
import { queryOne, run } from '../sql';

export const SETTING_AUTO_TEMPLATE = 'autoCardTemplate';
export const SETTING_CURRENT_BOOK = 'currentBookId';
export const SETTING_AI_LAST_MODEL = 'aiLastModel';
/** The `PRESET_VERSION` the current data was seeded with (see db/db.ts). */
export const SETTING_PRESETS_VERSION = 'presetsVersion';
/** AI Tab view: the last-selected 导向 stage key ('' = default chat). */
export const SETTING_AI_TAB_STAGE = 'aiTabStage';
/** AI Tab global thinking toggle (applies to every AI-Tab conversation). */
export const SETTING_AI_THINKING = 'aiThinking';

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

/** Last category selected in the Lore tab, isolated per book. */
function loreActiveCategoryKey(bookId: string): string {
  return `loreActiveCategory:${bookId}`;
}

export async function getLoreActiveCategoryId(
  db: DB,
  bookId: string,
): Promise<string | null> {
  return getSetting(db, loreActiveCategoryKey(bookId));
}

export async function setLoreActiveCategoryId(
  db: DB,
  bookId: string,
  categoryId: string,
): Promise<void> {
  await setSetting(db, loreActiveCategoryKey(bookId), categoryId);
}

/** Last model picked in an AI session, used only to preselect in the AI Tab. */
export type LastUsedModel = { configId: string; model: string };

export async function getLastUsedModel(db: DB): Promise<LastUsedModel | null> {
  const raw = await getSetting(db, SETTING_AI_LAST_MODEL);
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LastUsedModel>;
    if (typeof parsed.configId === 'string' && typeof parsed.model === 'string') {
      return { configId: parsed.configId, model: parsed.model };
    }
    return null;
  } catch {
    return null;
  }
}

export async function setLastUsedModel(
  db: DB,
  value: LastUsedModel | null,
): Promise<void> {
  if (value && value.configId && value.model) {
    await setSetting(db, SETTING_AI_LAST_MODEL, JSON.stringify(value));
  } else {
    await deleteSetting(db, SETTING_AI_LAST_MODEL);
  }
}

/** Last AI Tab view per book: a 导向 stage key, or '' for the default chat. */
function aiTabStageKey(bookId: string): string {
  return `aiTabStage:${bookId}`;
}

export async function getAiTabStage(db: DB, bookId: string): Promise<string> {
  const scoped = await getSetting(db, aiTabStageKey(bookId));
  if (scoped !== null) {
    return scoped;
  }
  // Fall back to the legacy global key until this book saves its own value.
  return (await getSetting(db, SETTING_AI_TAB_STAGE)) ?? '';
}

export async function setAiTabStage(
  db: DB,
  bookId: string,
  stageKey: string,
): Promise<void> {
  await setSetting(db, aiTabStageKey(bookId), stageKey);
  // Drop the legacy global key so it doesn't leak into other books.
  await deleteSetting(db, SETTING_AI_TAB_STAGE);
}

/** Global AI-Tab thinking toggle (default off). */
export async function getAiThinking(db: DB): Promise<boolean> {
  return (await getSetting(db, SETTING_AI_THINKING)) === '1';
}

export async function setAiThinking(db: DB, enabled: boolean): Promise<void> {
  await setSetting(db, SETTING_AI_THINKING, enabled ? '1' : '0');
}
