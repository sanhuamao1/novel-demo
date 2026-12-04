/**
 * @format
 */

import type { DB } from '@op-engineering/op-sqlite';
import {
  adoptCards,
  nextCopyTitle,
  resolveCardCategory,
  type CategoryLite,
} from '../src/lib/adoptCards';

const categories: CategoryLite[] = [
  { id: 'cat_character', name: '人物', icon: 'user' },
  { id: 'cat_place', name: '地点', icon: 'map' },
  { id: 'CustomId', name: '自定义', icon: null },
];

describe('resolveCardCategory', () => {
  it('matches by category name', () => {
    expect(resolveCardCategory({ categoryName: '人物' }, categories)).toBe('cat_character');
    expect(resolveCardCategory({ categoryName: '自定义' }, categories)).toBe('CustomId');
  });

  it('tolerates surrounding whitespace', () => {
    expect(resolveCardCategory({ categoryName: '  地点 ' }, categories)).toBe('cat_place');
  });

  it('returns null when nothing matches', () => {
    expect(resolveCardCategory({ categoryName: '不存在' }, categories)).toBeNull();
    expect(resolveCardCategory({ categoryName: '' }, categories)).toBeNull();
  });

  it('takes the first category on a duplicate name', () => {
    const dup: CategoryLite[] = [
      { id: 'a', name: '人物', icon: null },
      { id: 'b', name: '人物', icon: null },
    ];
    expect(resolveCardCategory({ categoryName: '人物' }, dup)).toBe('a');
  });
});

describe('nextCopyTitle', () => {
  it('keeps the base title when free', () => {
    expect(nextCopyTitle('铁无咎', new Set())).toBe('铁无咎');
    expect(nextCopyTitle('  铁无咎  ', new Set(['苏晚']))).toBe('铁无咎');
  });

  it('appends 副本 and then a numeric suffix', () => {
    expect(nextCopyTitle('铁无咎', new Set(['铁无咎']))).toBe('铁无咎 副本');
    expect(nextCopyTitle('铁无咎', new Set(['铁无咎', '铁无咎 副本']))).toBe('铁无咎 副本 2');
    expect(
      nextCopyTitle('铁无咎', new Set(['铁无咎', '铁无咎 副本', '铁无咎 副本 2'])),
    ).toBe('铁无咎 副本 3');
  });

  it('falls back to 未命名 for a blank base', () => {
    expect(nextCopyTitle('   ', new Set())).toBe('未命名');
  });
});

describe('adoptCards update path', () => {
  type Row = Record<string, unknown>;

  function makeDb(rowsById: Record<string, Row>): { db: DB; updates: Row[] } {
    const updates: Row[] = [];
    const execute = (sql: string, params: unknown[] = []) => {
      if (sql.includes('lore_categories')) {
        return Promise.resolve({ rows: [] as Row[] });
      }
      if (sql.includes('FROM lore_items WHERE id = ?')) {
        const row = rowsById[String(params[0])];
        return Promise.resolve({ rows: row ? [row] : [] });
      }
      if (sql.startsWith('UPDATE lore_items')) {
        updates.push({ sql, params });
        return Promise.resolve({ rows: [] as Row[], rowsAffected: 1 });
      }
      return Promise.resolve({ rows: [] as Row[] });
    };
    const db = {
      execute,
      transaction: (fn: (tx: { execute: typeof execute }) => Promise<void>) =>
        fn({ execute }),
    } as unknown as DB;
    return { db, updates };
  }

  it('updates an existing associated card in place by id', async () => {
    const { db, updates } = makeDb({
      card_1: { id: 'card_1', book_id: 'b1', title: '苏晚', content_md: '旧正文' },
    });
    const result = await adoptCards(db, {
      bookId: 'b1',
      items: [
        { categoryId: '', title: '苏晚', contentMd: '新正文', id: 'card_1' },
      ],
    });
    expect(result.overwritten).toBe(1);
    expect(result.created).toBe(0);
    // saveItem issued an UPDATE against the same id.
    expect(updates.some(u => String(u.params).includes('card_1'))).toBe(true);
  });

  it('falls back to create when the id is unknown (no category → skipped)', async () => {
    const { db } = makeDb({});
    const result = await adoptCards(db, {
      bookId: 'b1',
      items: [{ categoryId: '', title: '苏晚', contentMd: '新正文', id: 'ghost' }],
    });
    // Unknown id with no category cannot be created here → skipped.
    expect(result.overwritten).toBe(0);
    expect(result.created).toBe(0);
    expect(result.skipped).toBe(1);
  });
});
