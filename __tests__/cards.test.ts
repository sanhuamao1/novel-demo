/**
 * @format
 */

import { parseCardsPayload } from '../src/lib/cards';
import { readMessageMeta } from '../src/lib/messageMeta';

describe('parseCardsPayload', () => {
  it('parses an items payload', () => {
    const result = parseCardsPayload(
      JSON.stringify({
        items: [
          { categoryId: 'character', title: '铁无咎', contentMd: '## 概览\n铸剑师' },
          { categoryId: 'place', title: '铸剑炉', contentMd: '## 概览\n城西' },
        ],
      }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [
        { categoryId: 'character', title: '铁无咎', contentMd: '## 概览\n铸剑师' },
        { categoryId: 'place', title: '铸剑炉', contentMd: '## 概览\n城西' },
      ],
    });
  });

  it('strips a ```json fence', () => {
    const raw = '```json\n{"items":[{"title":"甲","contentMd":"正文"}]}\n```';
    const result = parseCardsPayload(raw);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.cards).toEqual([{ categoryId: '', title: '甲', contentMd: '正文' }]);
    }
  });

  it('accepts field aliases and only { items }', () => {
    const result = parseCardsPayload(
      JSON.stringify({ items: [{ category: 'place', title: '乙', content: '正文' }] }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [{ categoryId: 'place', title: '乙', contentMd: '正文' }],
    });
  });

  it('fills a missing title and drops fully empty items', () => {
    const result = parseCardsPayload(
      JSON.stringify({ items: [{ contentMd: '只有正文' }, { title: '', contentMd: '' }] }),
    );
    expect(result).toEqual({
      ok: true,
      cards: [{ categoryId: '', title: '未命名', contentMd: '只有正文' }],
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
});

describe('readMessageMeta', () => {
  it('parses the known fields', () => {
    expect(
      readMessageMeta(
        JSON.stringify({
          outputTemplateKey: 'output_cards',
          sceneId: 's1',
          categoryAnchorId: 'c1',
          error: 'boom',
        }),
      ),
    ).toEqual({
      outputTemplateKey: 'output_cards',
      sceneId: 's1',
      categoryAnchorId: 'c1',
      error: 'boom',
    });
  });

  it('falls back to empty fields for malformed or missing input', () => {
    const empty = {
      outputTemplateKey: null,
      sceneId: null,
      categoryAnchorId: null,
      error: null,
    };
    expect(readMessageMeta(undefined)).toEqual(empty);
    expect(readMessageMeta('')).toEqual(empty);
    expect(readMessageMeta('not json')).toEqual(empty);
    expect(readMessageMeta('null')).toEqual(empty);
  });
});

