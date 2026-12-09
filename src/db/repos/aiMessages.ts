import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run } from '../sql';
import type { AiMessageRole, AiMessageRow, AiMessageStatus } from '../types';

export type CreateMessageInput = {
  sessionId: string;
  role: AiMessageRole;
  content?: string;
  status?: AiMessageStatus;
  contextJson?: string | null;
  metaJson?: string;
};

export async function listMessages(db: DB, sessionId: string): Promise<AiMessageRow[]> {
  return queryAll<AiMessageRow>(
    db,
    'SELECT * FROM ai_messages WHERE session_id = ? ORDER BY sort ASC, created_at ASC',
    [sessionId],
  );
}

export async function getMessage(db: DB, id: string): Promise<AiMessageRow | null> {
  return queryOne<AiMessageRow>(db, 'SELECT * FROM ai_messages WHERE id = ?', [id]);
}

export async function createMessage(
  db: DB,
  input: CreateMessageInput,
): Promise<AiMessageRow> {
  const id = makeId();
  const ts = now();
  const sort = await nextSort(db, 'ai_messages', 'session_id = ?', [input.sessionId]);
  const content = input.content ?? '';
  const status = input.status ?? 'done';
  const metaJson = input.metaJson ?? '{}';
  const contextJson = input.contextJson ?? null;
  await run(
    db,
    `INSERT INTO ai_messages
       (id, session_id, role, content, status, context_json, meta_json, sort, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.sessionId, input.role, content, status, contextJson, metaJson, sort, ts],
  );
  return {
    id,
    session_id: input.sessionId,
    role: input.role,
    content,
    status,
    context_json: contextJson,
    meta_json: metaJson,
    sort,
    created_at: ts,
  };
}

export async function updateContent(db: DB, id: string, content: string): Promise<void> {
  await run(db, 'UPDATE ai_messages SET content = ? WHERE id = ?', [content, id]);
}

export async function setStatus(
  db: DB,
  id: string,
  status: AiMessageStatus,
  metaJson?: string,
): Promise<void> {
  if (metaJson === undefined) {
    await run(db, 'UPDATE ai_messages SET status = ? WHERE id = ?', [status, id]);
    return;
  }
  await run(db, 'UPDATE ai_messages SET status = ?, meta_json = ? WHERE id = ?', [
    status,
    metaJson,
    id,
  ]);
}

export async function deleteMessage(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM ai_messages WHERE id = ?', [id]);
}

function parseMeta(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Read-modify-write a message's `meta_json` inside one transaction, so
 * concurrent merges (e.g. adopting two cards) don't lose updates.
 */
export async function updateMessageMeta(
  db: DB,
  id: string,
  update: (meta: Record<string, unknown>) => Record<string, unknown>,
): Promise<void> {
  await db.transaction(async tx => {
    const row = await queryOne<{ meta_json: string }>(
      tx,
      'SELECT meta_json FROM ai_messages WHERE id = ?',
      [id],
    );
    if (!row) {
      return;
    }
    const next = update(parseMeta(row.meta_json));
    await run(tx, 'UPDATE ai_messages SET meta_json = ? WHERE id = ?', [
      JSON.stringify(next),
      id,
    ]);
  });
}

/** Merge fields into an existing message's `meta_json` (e.g. mark adopted). */
export async function mergeMessageMeta(
  db: DB,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  await updateMessageMeta(db, id, meta => ({ ...meta, ...patch }));
}
