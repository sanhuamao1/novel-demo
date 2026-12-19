import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import {
  parseSessionConfig,
  serializeSessionConfig,
  type SessionConfig,
} from '../../ai/agent/session/sessionConfig';
import { now, queryAll, queryOne, run } from '../sql';
import type { AiSessionRow } from '../types';

export type CreateSessionInput = {
  /** `null` = global scope (book-idea sessions, not tied to a book). */
  bookId: string | null;
  capabilityKey?: string;
  /** 导向 stage tag; null = a normal chat session. */
  stageKey?: string | null;
  presetId?: string | null;
  configJson?: string;
  title?: string;
};

/** SQL fragment + params for a session scope (`null` → `book_id IS NULL`). */
function scopeClause(bookId: string | null): { sql: string; params: string[] } {
  return bookId === null
    ? { sql: 'book_id IS NULL', params: [] }
    : { sql: 'book_id = ?', params: [bookId] };
}

export async function findEmpty(
  db: DB,
  bookId: string | null,
  excludeCapabilityKeys: string[] = [],
): Promise<AiSessionRow | null> {
  const scope = scopeClause(bookId);
  const excludeSql =
    excludeCapabilityKeys.length > 0
      ? ` AND capability_key NOT IN (${excludeCapabilityKeys.map(() => '?').join(', ')})`
      : '';
  return queryOne<AiSessionRow>(
    db,
    `SELECT * FROM ai_sessions
      WHERE ${scope.sql} AND stage_key IS NULL AND turn_count = 0${excludeSql}
      ORDER BY created_at DESC, id DESC
      LIMIT 1`,
    [...scope.params, ...excludeCapabilityKeys],
  );
}

export async function createSession(
  db: DB,
  input: CreateSessionInput,
): Promise<AiSessionRow> {
  const id = makeId();
  const ts = now();
  const title = input.title?.trim() || '未命名会话';
  const capabilityKey = input.capabilityKey ?? 'chat';
  const stageKey = input.stageKey ?? null;
  const presetId = input.presetId ?? null;
  const configJson = input.configJson ?? '{}';
  await run(
    db,
    `INSERT INTO ai_sessions
       (id, book_id, capability_key, stage_key, preset_id, config_json, ai_config_id, model,
        title, system_snapshot, pinned, unread, draft, turn_count, baseline_at,
        last_message_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, 0, 0, '', 0, 0, NULL, ?, ?)`,
    [id, input.bookId, capabilityKey, stageKey, presetId, configJson, title, ts, ts],
  );
  return {
    id,
    book_id: input.bookId,
    capability_key: capabilityKey,
    stage_key: stageKey,
    preset_id: presetId,
    config_json: configJson,
    ai_config_id: null,
    model: null,
    title,
    system_snapshot: null,
    pinned: 0,
    unread: 0,
    draft: '',
    turn_count: 0,
    baseline_at: 0,
    last_message_at: null,
    created_at: ts,
    updated_at: ts,
  };
}

export type ListSessionsOptions = {
  /** Include 导向 stage sessions (global 起书 history). */
  includeStageSessions?: boolean;
};

/** Sessions shown in a switcher: only chats that sent at least a turn. */
export async function listSessions(
  db: DB,
  bookId: string | null,
  options: ListSessionsOptions = {},
): Promise<AiSessionRow[]> {
  const scope = scopeClause(bookId);
  const stageClause = options.includeStageSessions ? '' : ' AND stage_key IS NULL';
  return queryAll<AiSessionRow>(
    db,
    `SELECT * FROM ai_sessions
      WHERE ${scope.sql}${stageClause} AND turn_count > 0
      ORDER BY pinned DESC, last_message_at DESC, created_at DESC`,
    scope.params,
  );
}

/** Count of global (book-idea) sessions that have at least one turn. */
export async function countGlobalSessions(db: DB): Promise<number> {
  const row = await queryOne<{ n: number }>(
    db,
    'SELECT COUNT(*) AS n FROM ai_sessions WHERE book_id IS NULL AND turn_count > 0',
  );
  return Number(row?.n ?? 0);
}

export async function getSession(db: DB, id: string): Promise<AiSessionRow | null> {
  return queryOne<AiSessionRow>(db, 'SELECT * FROM ai_sessions WHERE id = ?', [id]);
}

/**
 * The most recent session in a book bound to a stage tag. Each 导向 stage shows
 * its `stage_key`'s latest conversation. `bookId` may be null (global 起书).
 */
export async function findLatestByStage(
  db: DB,
  bookId: string | null,
  stageKey: string,
): Promise<AiSessionRow | null> {
  const scope = scopeClause(bookId);
  return queryOne<AiSessionRow>(
    db,
    `SELECT * FROM ai_sessions
      WHERE ${scope.sql} AND stage_key = ? AND preset_id IS NULL
      ORDER BY COALESCE(last_message_at, created_at) DESC, created_at DESC
      LIMIT 1`,
    [...scope.params, stageKey],
  );
}

/** Re-scope a session to a book (e.g. adopt the global 起书 session into a new book). */
export async function setBookId(db: DB, id: string, bookId: string): Promise<void> {
  await run(db, 'UPDATE ai_sessions SET book_id = ?, updated_at = ? WHERE id = ?', [
    bookId,
    now(),
    id,
  ]);
}

export async function hasMessages(db: DB, id: string): Promise<boolean> {
  const row = await queryOne<{ present: number }>(
    db,
    'SELECT EXISTS(SELECT 1 FROM ai_messages WHERE session_id = ?) AS present',
    [id],
  );
  return Number(row?.present ?? 0) === 1;
}

export async function setSnapshot(db: DB, id: string, system: string | null): Promise<void> {
  await run(db, 'UPDATE ai_sessions SET system_snapshot = ?, updated_at = ? WHERE id = ?', [
    system,
    now(),
    id,
  ]);
}

export async function setTitle(db: DB, id: string, title: string): Promise<void> {
  await run(db, 'UPDATE ai_sessions SET title = ?, updated_at = ? WHERE id = ?', [
    title.trim() || '未命名会话',
    now(),
    id,
  ]);
}

/** Replace a session's config JSON (e.g. user-edited associations). */
export async function setConfigJson(db: DB, id: string, configJson: string): Promise<void> {
  await run(db, 'UPDATE ai_sessions SET config_json = ?, updated_at = ? WHERE id = ?', [
    configJson,
    now(),
    id,
  ]);
}

/**
 * Read-modify-write a session's config so concurrent patches (tags, adopted
 * refs) never clobber each other with stale in-memory state.
 */
export async function updateSessionConfig(
  db: DB,
  id: string,
  patch: (config: SessionConfig) => SessionConfig,
): Promise<{ config: SessionConfig; configJson: string } | null> {
  const session = await getSession(db, id);
  if (!session) {
    return null;
  }
  const config = patch(parseSessionConfig(session.config_json));
  const configJson = serializeSessionConfig(config);
  await setConfigJson(db, id, configJson);
  return { config, configJson };
}

/** Update the capability/preset/config binding (only before the first turn). */
export async function setSetup(
  db: DB,
  id: string,
  setup: { capabilityKey: string; stageKey?: string | null; presetId: string | null; configJson: string },
): Promise<void> {
  const hasStage = setup.stageKey !== undefined;
  await run(
    db,
    `UPDATE ai_sessions
        SET capability_key = ?, preset_id = ?, config_json = ?${hasStage ? ', stage_key = ?' : ''}, updated_at = ?
      WHERE id = ?`,
    hasStage
      ? [setup.capabilityKey, setup.presetId, setup.configJson, setup.stageKey ?? null, now(), id]
      : [setup.capabilityKey, setup.presetId, setup.configJson, now(), id],
  );
}

export async function setModel(
  db: DB,
  id: string,
  configId: string | null,
  model: string | null = null,
): Promise<void> {
  await run(
    db,
    'UPDATE ai_sessions SET ai_config_id = ?, model = ?, updated_at = ? WHERE id = ?',
    [configId, model, now(), id],
  );
}

export async function setUnread(db: DB, id: string, value: number): Promise<void> {
  await run(db, 'UPDATE ai_sessions SET unread = ?, updated_at = ? WHERE id = ?', [
    value,
    now(),
    id,
  ]);
}

export async function setPinned(db: DB, id: string, value: number): Promise<void> {
  await run(db, 'UPDATE ai_sessions SET pinned = ?, updated_at = ? WHERE id = ?', [
    value,
    now(),
    id,
  ]);
}

export async function touch(db: DB, id: string, turnCount: number): Promise<void> {
  const ts = now();
  await run(
    db,
    `UPDATE ai_sessions
        SET turn_count = ?, last_message_at = ?, updated_at = ?,
            baseline_at = CASE WHEN baseline_at = 0 THEN ? ELSE baseline_at END
      WHERE id = ?`,
    [turnCount, ts, ts, ts, id],
  );
}

export async function deleteSession(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM ai_sessions WHERE id = ?', [id]);
}

/**
 * Delete every conversation of a stage in a book except one. Each stage keeps a
 * single (latest) conversation; older ones are pruned.
 */
export async function deleteOtherSessionsByStage(
  db: DB,
  bookId: string,
  stageKey: string,
  keepId: string,
): Promise<void> {
  await run(
    db,
    'DELETE FROM ai_sessions WHERE book_id = ? AND stage_key = ? AND id != ?',
    [bookId, stageKey, keepId],
  );
}

/** Delete all conversations of a stage in a book (used by stage reset). */
export async function deleteSessionsByStage(
  db: DB,
  bookId: string,
  stageKey: string,
): Promise<void> {
  await run(db, 'DELETE FROM ai_sessions WHERE book_id = ? AND stage_key = ?', [
    bookId,
    stageKey,
  ]);
}
