/**
 * @format
 */

import type { DB } from '@op-engineering/op-sqlite';
import { assembleSystem } from '../src/ai/contextBuilder';
import {
  CHAPTER_CONTEXT_KEY,
  CONTEXT_MAX_CHARS,
  listSceneContextOptions,
  parseSceneContexts,
  resolveContextBlocks,
  serializeSceneContexts,
} from '../src/lib/sceneContexts';

type FakeRow = Record<string, unknown>;

function makeDb(tables: { categories?: FakeRow[]; items?: FakeRow[] }): DB {
  return {
    execute: (sql: string) => {
      if (sql.includes('lore_categories')) {
        return Promise.resolve({ rows: tables.categories ?? [] });
      }
      if (sql.includes('lore_items')) {
        return Promise.resolve({ rows: tables.items ?? [] });
      }
      return Promise.resolve({ rows: [] });
    },
  } as unknown as DB;
}

const emptyDb = makeDb({});

describe('parseSceneContexts / serializeSceneContexts', () => {
  it('tolerates malformed and empty input', () => {
    expect(parseSceneContexts('')).toEqual([]);
    expect(parseSceneContexts('not json')).toEqual([]);
    expect(parseSceneContexts('null')).toEqual([]);
    expect(parseSceneContexts('{}')).toEqual([]);
  });

  it('keeps valid string keys, de-duplicated and ordered', () => {
    expect(parseSceneContexts('["chapter","cat1","chapter",""]')).toEqual([
      'chapter',
      'cat1',
    ]);
  });

  it('serializes a trimmed, de-duplicated list', () => {
    expect(serializeSceneContexts([' chapter ', 'chapter', 'cat1', ''])).toBe(
      '["chapter","cat1"]',
    );
    expect(serializeSceneContexts([])).toBe('[]');
  });
});

describe('listSceneContextOptions', () => {
  it('returns nothing for the idea group', async () => {
    expect(
      await listSceneContextOptions(emptyDb, {
        bookId: 'b1',
        group: 'idea',
        bookScoped: true,
      }),
    ).toEqual([]);
  });

  it('offers only 当前章 for menu scenes when not book-scoped', async () => {
    expect(
      await listSceneContextOptions(emptyDb, {
        bookId: 'b1',
        group: 'menu',
        bookScoped: false,
      }),
    ).toEqual([{ key: CHAPTER_CONTEXT_KEY, label: '当前章', scope: 'chapter' }]);
  });

  it('offers no document categories for card scenes when not book-scoped', async () => {
    expect(
      await listSceneContextOptions(emptyDb, {
        bookId: 'b1',
        group: 'card',
        bookScoped: false,
      }),
    ).toEqual([]);
  });

  it('appends document categories for a book-scoped menu scene', async () => {
    const db = makeDb({
      categories: [
        { id: 'c1', book_id: 'b1', name: '作品', view: 'document' },
        { id: 'c2', book_id: 'b1', name: '人物', view: 'card' },
        { id: 'c3', book_id: 'b1', name: '世界观', view: 'document' },
      ],
    });
    expect(
      await listSceneContextOptions(db, {
        bookId: 'b1',
        group: 'menu',
        bookScoped: true,
      }),
    ).toEqual([
      { key: CHAPTER_CONTEXT_KEY, label: '当前章', scope: 'chapter' },
      { key: 'c1', label: '作品', scope: 'book' },
      { key: 'c3', label: '世界观', scope: 'book' },
    ]);
  });
});

describe('resolveContextBlocks', () => {
  it('skips the chapter when no runtime chapter is provided', async () => {
    expect(await resolveContextBlocks(emptyDb, 'b1', [CHAPTER_CONTEXT_KEY])).toEqual([]);
  });

  it('resolves and truncates the runtime chapter', async () => {
    const long = '甲'.repeat(CONTEXT_MAX_CHARS + 20);
    const blocks = await resolveContextBlocks(emptyDb, 'b1', [CHAPTER_CONTEXT_KEY], {
      chapter: { title: '第一章', content: long },
    });
    expect(blocks).toHaveLength(1);
    expect(blocks[0].label).toContain('第一章');
    expect(blocks[0].content).toHaveLength(CONTEXT_MAX_CHARS);
  });

  it('drops an empty chapter body', async () => {
    expect(
      await resolveContextBlocks(emptyDb, 'b1', [CHAPTER_CONTEXT_KEY], {
        chapter: { title: '第一章', content: '   ' },
      }),
    ).toEqual([]);
  });

  it('resolves a document category only for the matching book', async () => {
    const db = makeDb({
      items: [
        {
          id: 'cat1',
          book_id: 'b1',
          category_id: 'cat1',
          title: '世界观',
          content_md: '世界正文',
          sort: 0,
          created_at: 0,
          updated_at: 0,
        },
      ],
    });
    expect(await resolveContextBlocks(db, 'b1', ['cat1'])).toEqual([
      { key: 'cat1', label: '世界观', content: '世界正文' },
    ]);
    expect(await resolveContextBlocks(db, 'b2', ['cat1'])).toEqual([]);
  });
});

describe('assembleSystem with 前置环境', () => {
  it('injects contexts before related content and output requirements', () => {
    const out =
      assembleSystem({
        scene: { system_prompt: '摘要规则' },
        contexts: [{ label: '当前章 · 第一章', content: '章节正文' }],
        related: [{ kind: 'template', name: '骨架', content: '模板正文' }],
        protocol: '只输出正文。',
      }) ?? '';

    expect(out).toContain('## 前置环境');
    expect(out).toContain('### 当前章 · 第一章\n```\n章节正文\n```');

    const ctx = out.indexOf('## 前置环境');
    const related = out.indexOf('## 关联内容');
    const output = out.indexOf('## 输出要求');
    expect(ctx).toBeGreaterThan(-1);
    expect(ctx).toBeLessThan(related);
    expect(related).toBeLessThan(output);
  });

  it('omits the section when there are no contexts', () => {
    const out = assembleSystem({ scene: { system_prompt: '正文' } }) ?? '';
    expect(out).not.toContain('## 前置环境');
  });
});
