/**
 * @format
 */

import { parseCardsPayload, sanitizeCardMarkdown } from '../src/lib/cards';
import { readMessageMeta } from '../src/lib/messageMeta';

describe('parseCardsPayload', () => {
  it('parses an items payload', () => {
    const result = parseCardsPayload(
      JSON.stringify({
        items: [
          { categoryName: 'character', title: '铁无咎', contentMd: '## 概览\n铸剑师' },
          { categoryName: 'place', title: '铸剑炉', contentMd: '## 概览\n城西' },
        ],
      }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [
        { categoryName: 'character', title: '铁无咎', contentMd: '## 概览\n铸剑师' },
        { categoryName: 'place', title: '铸剑炉', contentMd: '## 概览\n城西' },
      ],
    });
  });

  it('keeps an optional update id', () => {
    const result = parseCardsPayload(
      JSON.stringify({
        items: [
          { id: 'card_1', categoryName: '人物', title: '苏晚', contentMd: '新正文' },
          { categoryName: '人物', title: '林墨', contentMd: '新卡' },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards[0].id).toBe('card_1');
      expect(result.cards[1].id).toBeUndefined();
    }
  });

  it('strips a ```json fence', () => {
    const raw = '```json\n{"items":[{"title":"甲","contentMd":"正文"}]}\n```';
    const result = parseCardsPayload(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards).toEqual([{ categoryName: '', title: '甲', contentMd: '正文' }]);
    }
  });

  it('accepts field aliases and only { items }', () => {
    const result = parseCardsPayload(
      JSON.stringify({ items: [{ category: 'place', title: '乙', content: '正文' }] }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [{ categoryName: 'place', title: '乙', contentMd: '正文' }],
    });
  });

  it('fills a missing title and drops fully empty items', () => {
    const result = parseCardsPayload(
      JSON.stringify({ items: [{ contentMd: '只有正文' }, { title: '', contentMd: '' }] }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [{ categoryName: '', title: '未命名', contentMd: '只有正文' }],
    });
  });

  it('recovers from leading/trailing noise around the JSON object', () => {
    const result = parseCardsPayload(
      '这是结果：{"items":[{"title":"丙","contentMd":"正文"}]} 完毕',
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards[0].title).toBe('丙');
    }
  });

  it('treats a bare single card object as invalid (must be inside items)', () => {
    expect(parseCardsPayload(JSON.stringify({ title: '甲', contentMd: '正文' }))).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('rejects a non-array items and invalid json', () => {
    expect(parseCardsPayload(JSON.stringify({ items: 'nope' }))).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(parseCardsPayload('not json at all')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('reports empty input separately', () => {
    expect(parseCardsPayload('')).toEqual({ ok: false, reason: 'empty' });
    expect(parseCardsPayload('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('accepts an empty items array', () => {
    expect(parseCardsPayload(JSON.stringify({ items: [] }))).toEqual({
      ok: true,
      cards: [],
    });
  });

  it('ignores a truncated trailing object and keeps the first complete one', () => {
    const first = JSON.stringify({ items: [{ title: '甲', contentMd: 'A' }] });
    const truncated = '{"items":[{"title":"乙","contentMd":"B';
    const result = parseCardsPayload(`思考文字\n${first}\n${truncated}`);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards).toHaveLength(1);
      expect(result.cards[0].title).toBe('甲');
    }
  });

  it('prefers the last complete items object when several are present', () => {
    const first = JSON.stringify({ items: [{ title: '草稿', contentMd: 'A' }] });
    const second = JSON.stringify({ items: [{ title: '终稿', contentMd: 'B' }] });
    const result = parseCardsPayload(`${first}\n${second}`);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards[0].title).toBe('终稿');
    }
  });
});

describe('readMessageMeta', () => {
  it('parses the known fields', () => {
    expect(
      readMessageMeta(
        JSON.stringify({
          type: 'cards',
          capabilityKey: 'character',
          error: 'boom',
        }),
      ),
    ).toEqual({
      type: 'cards',
      capabilityKey: 'character',
      error: 'boom',
      adopted: false,
      adoptedIndices: [],
    });
  });

  it('defaults to text for an unknown or missing type', () => {
    expect(readMessageMeta(JSON.stringify({ type: 'bogus' })).type).toBe('text');
    expect(readMessageMeta(JSON.stringify({ type: 'question' })).type).toBe('question');
  });

  it('falls back to empty fields for malformed or missing input', () => {
    const empty = {
      type: 'text',
      capabilityKey: null,
      error: null,
      adopted: false,
      adoptedIndices: [],
    };
    expect(readMessageMeta(undefined)).toEqual(empty);
    expect(readMessageMeta('')).toEqual(empty);
    expect(readMessageMeta('not json')).toEqual(empty);
    expect(readMessageMeta('null')).toEqual(empty);
  });
});

describe('sanitizeCardMarkdown', () => {
  it('drops lines that copied the "pick one" menu (multiple □)', () => {
    const md = '## 封面\n- 角色类型：□ 主角　□ 配角　□ 反派\n- 核心矛盾：复仇';
    expect(sanitizeCardMarkdown(md)).toBe('## 封面\n- 核心矛盾：复仇');
  });

  it('unchecks a single chosen □ but keeps the value', () => {
    expect(sanitizeCardMarkdown('- 情感表达：□ 笨拙')).toBe('- 情感表达： 笨拙');
  });

  it('drops lines with unfilled placeholders', () => {
    const md = '- 能力：\n  - {{能力1}}\n  - 过目不忘';
    expect(sanitizeCardMarkdown(md)).toBe('- 能力：\n  - 过目不忘');
  });

  it('removes empty section headings left behind by dropped menu lines', () => {
    const md = '## 原型\n- □ 英雄　□ 导师\n## 经历\n- 少年失怙';
    expect(sanitizeCardMarkdown(md)).toBe('## 经历\n- 少年失怙');
  });

  it('collapses blank runs and trims the result', () => {
    expect(sanitizeCardMarkdown('\n\n## 一\n\n\n- 内容\n\n')).toBe('## 一\n\n- 内容');
  });

  it('strips fill-in hints from headings', () => {
    const md =
      '### 4.1 叙事功能原型（最多选 3 项）\n- 英雄：推动者\n' +
      '### 4.2 内在动机原型（最多选 3 项）\n- 战士：征服\n' +
      '- 核心关键词（参考勾选或改写，5–7 个）：\n  - 先画地图再走路';
    expect(sanitizeCardMarkdown(md)).toBe(
      '### 4.1 叙事功能原型\n- 英雄：推动者\n' +
        '### 4.2 内在动机原型\n- 战士：征服\n' +
        '- 核心关键词：\n  - 先画地图再走路',
    );
  });

  it('keeps legit parenthetical headings untouched', () => {
    const md = '## 简介（第一人称）\n正文';
    expect(sanitizeCardMarkdown(md)).toBe('## 简介（第一人称）\n正文');
  });

  it('strips word-count hints from field labels', () => {
    const md =
      '- 一句话梗概（100 字以内）：主角醒来\n' +
      '- 简介（800 字以内）：一段往事\n' +
      '- 简要描述（200 字以内，写清位置、氛围）：城市边缘';
    expect(sanitizeCardMarkdown(md)).toBe(
      '- 一句话梗概：主角醒来\n' +
        '- 简介：一段往事\n' +
        '- 简要描述：城市边缘',
    );
  });

  it('sanitizes AI card bodies during parsing', () => {
    const result = parseCardsPayload(
      JSON.stringify({
        items: [{ title: '林野', contentMd: '- 角色类型：□ 主角　□ 配角\n- 身份：医生' }],
      }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [{ categoryName: '', title: '林野', contentMd: '- 身份：医生' }],
    });
  });

  it('cuts a leaked generation guide block and drops html comments', () => {
    const md =
      '## 一、基础标识\n- 类型/题材：玄幻\n' +
      '<!-- 以下为生成指引 -->\n' +
      '```guide\n【标题】写书名\n- 框架说明……\n```\n' +
      '- 基调：沉郁黑暗';
    expect(sanitizeCardMarkdown(md)).toBe(
      '## 一、基础标识\n- 类型/题材：玄幻\n- 基调：沉郁黑暗',
    );
  });

  it('strips single/multi-select hints from field labels', () => {
    const md =
      '- 篇幅/预计字数（单选：短篇 / 中篇 / 长篇 / 超长篇）：长篇\n' +
      '- 基调（多选，最多 3 项：沉郁黑暗 / 轻松幽默 / 悬疑紧张）：沉郁黑暗、悬疑紧张';
    expect(sanitizeCardMarkdown(md)).toBe(
      '- 篇幅/预计字数：长篇\n- 基调：沉郁黑暗、悬疑紧张',
    );
  });
});

