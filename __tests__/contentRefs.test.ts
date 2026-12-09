/**
 * @format
 */

import type { DB } from '@op-engineering/op-sqlite';
import {
  CONTEXT_MAX_CHARS,
  mergeContentRefs,
  parseContentRefs,
  refKey,
  resolveContentRefs,
  resolveSources,
  serializeContentRefs,
} from '../src/lib/contentRefs';

type FakeRow = Record<string, unknown>;
type Handler = (sql: string, params: unknown[]) => FakeRow[];

function makeDb(handler: Handler): DB {
  return {
    execute: (sql: string, params: unknown[] = []) =>
      Promise.resolve({ rows: handler(sql, params) }),
  } as unknown as DB;
}

describe('ContentRef parse / serialize', () => {
  it('tolerates malformed and empty input', () => {
    expect(parseContentRefs('')).toEqual([]);
    expect(parseContentRefs('not json')).toEqual([]);
    expect(parseContentRefs('null')).toEqual([]);
    expect(parseContentRefs('{}')).toEqual([]);
  });

  it('keeps valid refs, de-duplicated and ordered', () => {
    const raw = JSON.stringify([
      { kind: 'card', id: 'c1' },
      { kind: 'card', id: 'c1' },
      { kind: 'template', id: 't1' },
      { kind: 'chapter', id: 'current' },
      { kind: 'bogus', id: 'x' },
    ]);
    expect(parseContentRefs(raw)).toEqual([
      { kind: 'card', id: 'c1' },
      { kind: 'template', id: 't1' },
      { kind: 'chapter', id: 'current' },
    ]);
  });

  it('serializes a de-duplicated list', () => {
    expect(
      serializeContentRefs([
        { kind: 'card', id: 'c1' },
        { kind: 'card', id: 'c1' },
      ]),
    ).toBe('[{"kind":"card","id":"c1"}]');
    expect(serializeContentRefs([])).toBe('[]');
  });

  it('merges ref lists in order, dropping duplicates across lists', () => {
    expect(
      mergeContentRefs(
        [
          { kind: 'template', id: 't1' },
          { kind: 'card', id: 'c1' },
        ],
        [
          { kind: 'card', id: 'c1' },
          { kind: 'card', id: 'c2' },
        ],
      ),
    ).toEqual([
      { kind: 'template', id: 't1' },
      { kind: 'card', id: 'c1' },
      { kind: 'card', id: 'c2' },
    ]);
  });

  it('builds stable keys', () => {
    expect(refKey({ kind: 'card', id: 'x' })).toBe('card:x');
    expect(refKey({ kind: 'chapter', id: 'current' })).toBe('chapter:current');
  });
});

describe('resolveContentRefs', () => {
  const emptyDb = makeDb(() => []);

  it('resolves the runtime chapter as 当前章 and truncates it', async () => {
    const long = '甲'.repeat(CONTEXT_MAX_CHARS + 20);
    const blocks = await resolveContentRefs(emptyDb, 'b1', [{ kind: 'chapter', id: 'current' }], {
      chapter: { title: '第一章', content: long },
    });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe('chapter');
    expect(blocks[0].label).toContain('第一章');
    expect(blocks[0].content).toHaveLength(CONTEXT_MAX_CHARS);
  });

  it('drops a dynamic chapter when no runtime chapter is provided', async () => {
    expect(
      await resolveContentRefs(emptyDb, 'b1', [{ kind: 'chapter', id: 'current' }]),
    ).toEqual([]);
  });

  it('labels a concrete chapter as 章节 · 标题 (not 当前章)', async () => {
    const db = makeDb(sql =>
      sql.includes('chapters')
        ? [{ title: '第二章', content: '章节正文', book_id: 'b1' }]
        : [],
    );
    expect(await resolveContentRefs(db, 'b1', [{ kind: 'chapter', id: 'ch2' }])).toEqual([
      { kind: 'chapter', label: '章节 · 第二章', content: '章节正文' },
    ]);
  });

  it('resolves a template to a 模板 block', async () => {
    const db = makeDb(sql =>
      sql.includes('md_templates') ? [{ name: '人物', content: '模板正文' }] : [],
    );
    expect(await resolveContentRefs(db, 'b1', [{ kind: 'template', id: 't1' }])).toEqual([
      { kind: 'template', label: '模板 · 人物', content: '模板正文' },
    ]);
  });

  it('resolves a card with a 分类 · 标题 label and drops another book', async () => {
    const db = makeDb(() => [
      {
        book_id: 'b1',
        title: '苏晚',
        content_md: '人物正文',
        category_name: '人物',
      },
    ]);
    expect(await resolveContentRefs(db, 'b1', [{ kind: 'card', id: 'c1' }])).toEqual([
      { kind: 'card', label: '人物 · 苏晚', content: '人物正文', refId: 'c1' },
    ]);
    expect(await resolveContentRefs(db, 'b2', [{ kind: 'card', id: 'c1' }])).toEqual([]);
  });
});

describe('resolveSources', () => {
  it('resolves template keys to template ids', async () => {
    const db = makeDb(sql =>
      sql.includes('md_templates') ? [{ id: 'tpl1' }] : [],
    );
    expect(
      await resolveSources(db, 'b1', [{ kind: 'template', key: 'character' }]),
    ).toEqual([{ kind: 'template', id: 'tpl1' }]);
  });

  it('resolves a cards source to every card in the category', async () => {
    const db = makeDb(sql => {
      if (sql.includes('lore_categories')) {
        return [{ id: 'cat-character' }];
      }
      if (sql.includes('lore_items')) {
        return [
          { id: 'main_1', content_md: '' },
          { id: 'main_2', content_md: '' },
        ];
      }
      return [];
    });
    expect(await resolveSources(db, 'b1', [{ kind: 'cards', key: 'character' }])).toEqual([
      { kind: 'card', id: 'main_1' },
      { kind: 'card', id: 'main_2' },
    ]);
  });

  it('keeps only cards whose body passes the filter', async () => {
    const db = makeDb(sql => {
      if (sql.includes('lore_categories')) {
        return [{ id: 'cat-character' }];
      }
      if (sql.includes('lore_items')) {
        return [
          { id: 'main_1', content_md: '- 角色类型：主角\n- 身份：捕快' },
          { id: 'side_1', content_md: '- 角色类型：配角\n- 身份：药童' },
        ];
      }
      return [];
    });
    expect(
      await resolveSources(db, 'b1', [
        { kind: 'cards', key: 'character', filter: md => md.includes('主角') },
      ]),
    ).toEqual([{ kind: 'card', id: 'main_1' }]);
  });

  it('skips cards sources without a book', async () => {
    expect(await resolveSources(makeDb(() => []), null, [{ kind: 'cards', key: 'work' }])).toEqual(
      [],
    );
  });

  it('keeps 本章 dynamic', async () => {
    expect(
      await resolveSources(makeDb(() => []), 'b1', [{ kind: 'chapter', current: true }]),
    ).toEqual([{ kind: 'chapter', id: 'current' }]);
  });
});
