/**
 * @format
 */

import {
  parseRelations,
  relationsOfItem,
  rewriteRelationName,
  serializeRelations,
} from '../src/lib/relations';

describe('parseRelations', () => {
  it('parses forward/both with and without a description', () => {
    const text = '李长风 -> 老刀 | 师徒\n李长风 - 苏晚 | 旧识\n落雁城 - 铁匠铺';
    const { relations, errors, lines } = parseRelations(text);

    expect(errors).toHaveLength(0);
    expect(lines).toHaveLength(3);
    expect(relations[0]).toEqual({
      from: '李长风',
      to: '老刀',
      dir: 'forward',
      desc: '师徒',
    });
    expect(relations[1]).toEqual({
      from: '李长风',
      to: '苏晚',
      dir: 'both',
      desc: '旧识',
    });
    expect(relations[2]).toEqual({
      from: '落雁城',
      to: '铁匠铺',
      dir: 'both',
      desc: '',
    });
  });

  it('keeps comments/blank lines and flags unparseable lines', () => {
    const text = '# 注释\n\n张三 => 李四\n王五 -> 赵六';
    const { lines, relations, errors } = parseRelations(text);

    expect(lines[0]).toEqual({ kind: 'raw', line: 0, raw: '# 注释' });
    expect(lines[1].kind).toBe('raw');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ line: 2, raw: '张三 => 李四' });
    expect(relations).toHaveLength(1);
  });

  it('splits the description at the first pipe only', () => {
    const { relations } = parseRelations('A -> B | 朋|友');
    expect(relations[0].desc).toBe('朋|友');
  });

  it('returns an empty result for empty text', () => {
    expect(parseRelations('')).toEqual({ lines: [], relations: [], errors: [] });
  });
});

describe('serializeRelations', () => {
  it('round-trips raw/error lines verbatim', () => {
    const text = '# 注释\n张三 => 李四';
    expect(serializeRelations(parseRelations(text).lines)).toBe(text);
  });

  it('formats relation lines canonically', () => {
    const parsed = parseRelations('A->B|师徒');
    expect(serializeRelations(parsed.lines)).toBe('A -> B | 师徒');
  });

  it('drops incomplete draft rows', () => {
    const text = serializeRelations([
      {
        kind: 'relation',
        line: 0,
        raw: '',
        relation: { from: '', to: '', dir: 'forward', desc: '' },
      },
    ]);
    expect(text).toBe('');
  });
});

describe('rewriteRelationName', () => {
  it('rewrites both endpoints and leaves descriptions untouched', () => {
    const text =
      '# 注释\n李长风 -> 老刀 | 师徒\n李长风 - 苏晚 | 旧识\n苏晚 -> 老刀';
    const result = rewriteRelationName(text, '李长风', '李长风2');

    expect(result.count).toBe(2);
    expect(result.text).toBe(
      '# 注释\n李长风2 -> 老刀 | 师徒\n李长风2 - 苏晚 | 旧识\n苏晚 -> 老刀',
    );
  });

  it('does not touch a description that happens to contain the old name', () => {
    const text = 'A -> B | 李长风';
    const result = rewriteRelationName(text, '李长风', 'X');
    expect(result.count).toBe(0);
    expect(result.text).toBe(text);
  });

  it('handles empty text', () => {
    expect(rewriteRelationName('', 'A', 'B')).toEqual({ text: '', count: 0 });
  });
});

describe('relationsOfItem', () => {
  it('maps outgoing, incoming and both directions', () => {
    const text =
      '李长风 -> 老刀 | 师徒\n苏晚 - 李长风 | 旧识\n老刀 -> 李长风 | 对手';
    const views = relationsOfItem(text, '李长风');

    expect(views).toEqual([
      { dir: 'out', other: '老刀', desc: '师徒' },
      { dir: 'both', other: '苏晚', desc: '旧识' },
      { dir: 'in', other: '老刀', desc: '对手' },
    ]);
  });

  it('returns nothing for a card with no relation lines', () => {
    expect(relationsOfItem('A -> B', 'C')).toEqual([]);
  });
});
