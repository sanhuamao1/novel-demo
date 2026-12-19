/**
 * @format
 */

import { sanitizeCardMarkdown, toParsedCards } from '../src/lib/cards';
import { readMessageMeta } from '../src/lib/messageMeta';

describe('toParsedCards', () => {
  it('normalizes an emit_cards items array', () => {
    expect(
      toParsedCards([
        { categoryName: 'character', title: '铁无咎', contentMd: '## 概览\n铸剑师' },
        { categoryName: 'place', title: '铸剑炉', contentMd: '## 概览\n城西' },
      ]),
    ).toEqual([
      { categoryName: 'character', title: '铁无咎', contentMd: '## 概览\n铸剑师' },
      { categoryName: 'place', title: '铸剑炉', contentMd: '## 概览\n城西' },
    ]);
  });

  it('keeps an optional update id', () => {
    const cards = toParsedCards([
      { id: 'card_1', categoryName: '人物', title: '苏晚', contentMd: '新正文' },
      { categoryName: '人物', title: '林墨', contentMd: '新卡' },
    ]);
    expect(cards[0].id).toBe('card_1');
    expect(cards[1].id).toBeUndefined();
  });

  it('accepts field aliases', () => {
    expect(
      toParsedCards([{ category: 'place', title: '乙', content: '正文' }]),
    ).toEqual([{ categoryName: 'place', title: '乙', contentMd: '正文' }]);
  });

  it('fills a missing title and drops fully empty items', () => {
    expect(
      toParsedCards([{ contentMd: '只有正文' }, { title: '', contentMd: '' }]),
    ).toEqual([{ categoryName: '', title: '未命名', contentMd: '只有正文' }]);
  });

  it('returns an empty list for a non-array', () => {
    expect(toParsedCards('nope')).toEqual([]);
    expect(toParsedCards(undefined)).toEqual([]);
  });
});

describe('readMessageMeta', () => {
  it('parses the known fields and structured payloads', () => {
    const meta = readMessageMeta(
      JSON.stringify({
        type: 'cards',
        capabilityKey: 'character',
        error: 'boom',
        items: [{ categoryName: '人物', title: '苏晚', contentMd: '正文' }],
      }),
    );
    expect(meta.type).toBe('cards');
    expect(meta.capabilityKey).toBe('character');
    expect(meta.error).toBe('boom');
    expect(meta.adopted).toBe(false);
    expect(meta.adoptedIndices).toEqual([]);
    expect(meta.items).toEqual([{ categoryName: '人物', title: '苏晚', contentMd: '正文' }]);
    expect(meta.question).toBeNull();
  });

  it('parses the display-only preamble', () => {
    const meta = readMessageMeta(
      JSON.stringify({
        type: 'cards',
        items: [{ categoryName: '作品', title: '作品', contentMd: '正文' }],
        preamble: '先补齐作品卡的定位与卖点。',
      }),
    );
    expect(meta.preamble).toBe('先补齐作品卡的定位与卖点。');
    expect(readMessageMeta(JSON.stringify({ type: 'cards' })).preamble).toBe('');
  });

  it('parses a question payload', () => {
    const meta = readMessageMeta(
      JSON.stringify({
        type: 'question',
        question: { topic: '方向', question: '选哪个？', options: [{ label: 'A' }] },
      }),
    );
    expect(meta.type).toBe('question');
    expect(meta.question?.question).toBe('选哪个？');
    expect(meta.question?.options).toEqual([{ label: 'A' }]);
  });

  it('defaults to text for an unknown or missing type', () => {
    expect(readMessageMeta(JSON.stringify({ type: 'bogus' })).type).toBe('text');
  });

  it('falls back to empty fields for malformed or missing input', () => {
    const empty = {
      type: 'text',
      capabilityKey: null,
      error: null,
      adopted: false,
      adoptedIndices: [],
      items: [],
      question: null,
      reasoning: '',
      preamble: '',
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

  it('sanitizes AI card bodies when normalizing tool output', () => {
    expect(
      toParsedCards([
        { title: '林野', contentMd: '- 角色类型：□ 主角　□ 配角\n- 身份：医生' },
      ]),
    ).toEqual([{ categoryName: '', title: '林野', contentMd: '- 身份：医生' }]);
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

