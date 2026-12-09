import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { now, queryAll, run } from '../sql';
import type { AiTraceKind, AiTraceRow } from '../types';

export type AppendTraceInput = {
  sessionId: string;
  messageId: string | null;
  stepIndex: number;
  kind: AiTraceKind;
  tool?: string | null;
  argsJson?: string | null;
  resultDigest?: string | null;
  status?: string;
};

/** Persist one agent step (display-only; never fed back into chat history). */
export async function appendTrace(db: DB, input: AppendTraceInput): Promise<void> {
  await run(
    db,
    `INSERT INTO ai_traces
       (id, session_id, message_id, step_index, kind, tool, args_json, result_digest, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      makeId(),
      input.sessionId,
      input.messageId,
      input.stepIndex,
      input.kind,
      input.tool ?? null,
      input.argsJson ?? null,
      input.resultDigest ?? null,
      input.status ?? 'done',
      now(),
    ],
  );
}

export async function listTracesByMessage(db: DB, messageId: string): Promise<AiTraceRow[]> {
  return queryAll<AiTraceRow>(
    db,
    'SELECT * FROM ai_traces WHERE message_id = ? ORDER BY step_index ASC, created_at ASC',
    [messageId],
  );
}

export async function listTracesBySession(db: DB, sessionId: string): Promise<AiTraceRow[]> {
  return queryAll<AiTraceRow>(
    db,
    'SELECT * FROM ai_traces WHERE session_id = ? ORDER BY created_at ASC',
    [sessionId],
  );
}

export async function deleteTracesBySession(db: DB, sessionId: string): Promise<void> {
  await run(db, 'DELETE FROM ai_traces WHERE session_id = ?', [sessionId]);
}
