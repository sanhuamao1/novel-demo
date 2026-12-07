/**
 * @format
 */

import type { DB } from '@op-engineering/op-sqlite';
import { findLatestByCapability, setBookId } from '../src/db/repos/aiSessions';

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

describe('findLatestByCapability', () => {
  it('scopes by book + capability and orders by recency', async () => {
    const { db, calls } = makeDb(() => [
      { id: 's1', book_id: 'b1', capability_key: 'outline_overall', turn_count: 1 },
    ]);
    const row = await findLatestByCapability(db, 'b1', 'outline_overall');
    expect(row?.id).toBe('s1');
    expect(calls[0].sql).toContain('capability_key = ?');
    expect(calls[0].params).toEqual(['b1', 'outline_overall']);
  });

  it('returns null when there is no matching session', async () => {
    const { db } = makeDb(() => []);
    expect(await findLatestByCapability(db, 'b1', 'outline_overall')).toBeNull();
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
