/**
 * @format
 */

import type { DB } from '@op-engineering/op-sqlite';
import { findLatestByStage, listSessions, setBookId } from '../src/db/repos/aiSessions';

type FakeRow = Record<string, unknown>;
type Handler = (sql: string, params: unknown[]) => FakeRow[];

function makeDb(handler: Handler): { db: DB; calls: { sql: string; params: unknown[] }[] } {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db = {
    execute: (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return Promise.resolve({ rows: handler(sql, params) });
    },
  } as unknown as DB;
  return { db, calls };
}

describe('findLatestByStage', () => {
  it('scopes by book + stage_key and orders by recency', async () => {
    const { db, calls } = makeDb(() => [
      { id: 's1', book_id: 'b1', stage_key: 'setup', turn_count: 1 },
    ]);
    const row = await findLatestByStage(db, 'b1', 'setup');
    expect(row?.id).toBe('s1');
    expect(calls[0].sql).toContain('stage_key = ?');
    expect(calls[0].params).toEqual(['b1', 'setup']);
  });

  it('returns null when there is no matching session', async () => {
    const { db } = makeDb(() => []);
    expect(await findLatestByStage(db, 'b1', 'setup')).toBeNull();
  });

  it('supports the global scope (bookId null)', async () => {
    const { db, calls } = makeDb(() => []);
    await findLatestByStage(db, null, 'setup');
    expect(calls[0].sql).toContain('book_id IS NULL');
    expect(calls[0].params).toEqual(['setup']);
  });
});

describe('listSessions', () => {
  it('excludes stage sessions by default', async () => {
    const { db, calls } = makeDb(() => []);
    await listSessions(db, null);
    expect(calls[0].sql).toContain('stage_key IS NULL');
    expect(calls[0].sql).toContain('book_id IS NULL');
  });

  it('includes stage sessions when asked (global 导向 history)', async () => {
    const { db, calls } = makeDb(() => []);
    await listSessions(db, null, { includeStageSessions: true });
    expect(calls[0].sql).not.toContain('stage_key IS NULL');
    expect(calls[0].sql).toContain('turn_count > 0');
  });
});

describe('setBookId', () => {
  it('re-scopes a session to a book', async () => {
    const { db, calls } = makeDb(() => []);
    await setBookId(db, 's1', 'b2');
    expect(calls[0].sql).toContain('UPDATE ai_sessions SET book_id = ?');
    expect(calls[0].params[0]).toBe('b2');
  });
});
