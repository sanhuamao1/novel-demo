/**
 * @format
 */

import { createItem } from '../src/db/repos/items';
import type { Executor } from '../src/db/sql';

type Insert = { sql: string; params: unknown[] };

function makeExecutor(): { executor: Executor; inserts: Insert[] } {
  const inserts: Insert[] = [];
  const executor = {
    execute: (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('SELECT MAX(sort)')) {
        return Promise.resolve({ rows: [{ max_sort: null }] });
      }
      inserts.push({ sql, params });
      return Promise.resolve({ rows: [], rowsAffected: 1 });
    },
  } as unknown as Executor;
  return { executor, inserts };
}

describe('createItem id', () => {
  it('uses a provided pre-generated id', async () => {
    const { executor, inserts } = makeExecutor();
    const row = await createItem(executor, {
      bookId: 'book',
      categoryId: 'cat',
      title: '林远',
      content: '正文',
      id: 'abc123def456',
    });
    expect(row.id).toBe('abc123def456');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.params[0]).toBe('abc123def456');
  });

  it('generates a random id when none is provided', async () => {
    const { executor } = makeExecutor();
    const row = await createItem(executor, {
      bookId: 'book',
      categoryId: 'cat',
      title: '林远',
      content: '正文',
    });
    expect(row.id).toMatch(/^[a-z0-9]{12}$/);
  });
});
