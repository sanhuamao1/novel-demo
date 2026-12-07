/**
 * @format
 */

import {
  addRelationText,
  buildRelationText,
  groupRelations,
  parseRelations,
  relationsOfItem,
  removeRelationText,
  rewriteRelationById,
  serializeRelations,
  setRelationDescText,
  wouldCreateOwnCycle,
  type RelationEnd,
} from '../src/lib/relations';

const id = (ch: string) => ch.repeat(12);
const end = (char: string, title: string): RelationEnd => ({ id: id(char), title });

describe('parseRelations', () => {
  it('parses forward/both with ids and descriptions', () => {
    const text =
      '李长风#aaaaaaaaaaaa -> 老刀#bbbbbbbbbbbb | 师徒\n李长风#aaaaaaaaaaaa - 苏晚#cccccccccccc | 旧识';
    const { relations, errors, lines } = parseRelations(text);

    expect(errors).toHaveLength(0);
    expect(lines).toHaveLength(2);
    expect(relations[0]).toEqual({
      from: '李长风',
      to: '老刀',
      fromId: id('a'),
      toId: id('b'),
      dir: 'forward',
      desc: '师徒',
    });
    expect(relations[1]).toEqual({
      from: '李长风',
      to: '苏晚',
      fromId: id('a'),
      toId: id('c'),
      dir: 'both',
      desc: '旧识',
    });
  });

  it('keeps comments/blank lines and flags unparseable lines', () => {
    const text = '# 注释\n\n张三 => 李四\n王五#bbbbbbbbbbbb -> 赵六#cccccccccccc';
    const { lines, relations, errors } = parseRelations(text);

    expect(lines[0]).toEqual({ kind: 'raw', line: 0, raw: '# 注释' });
    expect(lines[1].kind).toBe('raw');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ line: 2, raw: '张三 => 李四' });
    expect(relations).toHaveLength(1);
  });

  it('splits the description at the first pipe only', () => {
    const { relations } = parseRelations('A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb | 朋|友');
    expect(relations[0].desc).toBe('朋|友');
  });

  it('parses ownership with > and drops its description', () => {
    const { relations } = parseRelations(
      '张三#aaaaaaaaaaaa > 青云门#bbbbbbbbbbbb\n李四#cccccccccccc > 青云门#bbbbbbbbbbbb | 弟子',
    );
    expect(relations[0]).toEqual({
      from: '张三',
      to: '青云门',
      fromId: id('a'),
      toId: id('b'),
      dir: 'own',
      desc: '',
    });
    expect(relations[1].dir).toBe('own');
    expect(relations[1].desc).toBe('');
  });

  it('returns an empty result for empty text', () => {
    expect(parseRelations('')).toEqual({ lines: [], relations: [], errors: [] });
  });
});

describe('groupRelations', () => {
  it('merges by right node id + type and orders 归属/单向/双向', () => {
    const relations = parseRelations(
      'B#bbbbbbbbbbbb -> C#cccccccccccc\n' +
        'A#aaaaaaaaaaaa -> C#cccccccccccc\n' +
        'D#dddddddddddd > P#pppppppppppp\n' +
        'F#ffffffffffff > P#pppppppppppp\n' +
        'A#aaaaaaaaaaaa - C#cccccccccccc | x',
    ).relations;
    const groups = groupRelations(relations);
    expect(groups.length).toBe(3);
    expect(groups[0]).toMatchObject({
      to: 'C',
      toId: id('c'),
      dir: 'forward',
      desc: '',
    });
    expect(groups[0].froms.map(item => item.title)).toEqual(['A', 'B']);
    expect(groups[1]).toMatchObject({ to: 'C', dir: 'both', desc: 'x' });
    expect(groups[2]).toMatchObject({ to: 'P', dir: 'own' });
    expect(groups[2].froms.map(item => item.title)).toEqual(['D', 'F']);
  });

  it('builds canonical text with raw lines appended last', () => {
    const relations = parseRelations(
      'B#bbbbbbbbbbbb -> C#cccccccccccc\n' +
        'D#dddddddddddd > P#pppppppppppp\n' +
        'A#aaaaaaaaaaaa -> C#cccccccccccc',
    ).relations;
    const text = buildRelationText(groupRelations(relations), ['# 注释', 'bad => line']);
    expect(text).toBe(
      'A#aaaaaaaaaaaa -> C#cccccccccccc\n' +
        'B#bbbbbbbbbbbb -> C#cccccccccccc\n' +
        'D#dddddddddddd > P#pppppppppppp\n' +
        '# 注释\nbad => line',
    );
  });
});

describe('serializeRelations', () => {
  it('round-trips raw/error lines verbatim', () => {
    const text = '# 注释\n张三 => 李四';
    expect(serializeRelations(parseRelations(text).lines)).toBe(text);
  });

  it('formats relation lines canonically with ids', () => {
    const parsed = parseRelations('A#aaaaaaaaaaaa->B#bbbbbbbbbbbb|师徒');
    expect(serializeRelations(parsed.lines)).toBe(
      'A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb | 师徒',
    );
  });

  it('drops incomplete draft rows', () => {
    const text = serializeRelations([
      {
        kind: 'relation',
        line: 0,
        raw: '',
        relation: {
          from: '',
          to: '',
          fromId: '',
          toId: '',
          dir: 'forward',
          desc: '',
        },
      },
    ]);
    expect(text).toBe('');
  });
});

describe('rewriteRelationById', () => {
  it('rewrites both endpoints by id and leaves descriptions untouched', () => {
    const text =
      '# 注释\n' +
      '李长风#aaaaaaaaaaaa -> 老刀#bbbbbbbbbbbb | 师徒\n' +
      '李长风#aaaaaaaaaaaa - 苏晚#cccccccccccc | 旧识\n' +
      '苏晚#cccccccccccc -> 老刀#bbbbbbbbbbbb';
    const result = rewriteRelationById(text, id('a'), '李长风2');

    expect(result.count).toBe(2);
    expect(result.text).toBe(
      '# 注释\n' +
        '李长风2#aaaaaaaaaaaa -> 老刀#bbbbbbbbbbbb | 师徒\n' +
        '李长风2#aaaaaaaaaaaa - 苏晚#cccccccccccc | 旧识\n' +
        '苏晚#cccccccccccc -> 老刀#bbbbbbbbbbbb',
    );
  });

  it('handles empty text', () => {
    expect(rewriteRelationById('', id('a'), 'X')).toEqual({ text: '', count: 0 });
  });
});

describe('addRelationText', () => {
  it('adds a relation and preserves comments', () => {
    const result = addRelationText(
      '# 注释\nA#aaaaaaaaaaaa -> B#bbbbbbbbbbbb',
      end('c', 'C'),
      end('d', 'D'),
      'forward',
    );
    expect(result.ok).toBe(true);
    expect(result.text).toBe(
      'A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb\nC#cccccccccccc -> D#dddddddddddd\n# 注释',
    );
  });

  it('overwrites the same ordered pair with a new type', () => {
    const result = addRelationText(
      'A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb',
      end('a', 'A'),
      end('b', 'B'),
      'both',
    );
    expect(result.ok).toBe(true);
    expect(result.text).toBe('A#aaaaaaaaaaaa - B#bbbbbbbbbbbb');
  });

  it('rejects self relations and own cycles', () => {
    expect(addRelationText('', end('a', 'A'), end('a', 'A'), 'both').ok).toBe(false);
    const cyclic = addRelationText(
      'A#aaaaaaaaaaaa > B#bbbbbbbbbbbb\nB#bbbbbbbbbbbb > C#cccccccccccc',
      end('c', 'C'),
      end('a', 'A'),
      'own',
    );
    expect(cyclic.ok).toBe(false);
    expect(cyclic.reason).toBe('归属关系不能形成环');
  });

  it('detects ownership cycles', () => {
    const relations = parseRelations(
      'A#aaaaaaaaaaaa > B#bbbbbbbbbbbb\nB#bbbbbbbbbbbb > C#cccccccccccc',
    ).relations;
    expect(wouldCreateOwnCycle(relations, end('c', 'C'), end('a', 'A'))).toBe(true);
    expect(wouldCreateOwnCycle(relations, end('a', 'A'), end('c', 'C'))).toBe(false);
  });
});

describe('removeRelationText / setRelationDescText', () => {
  it('removes only the matching relation', () => {
    const text = removeRelationText(
      'A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb | x\nA#aaaaaaaaaaaa - B#bbbbbbbbbbbb',
      end('a', 'A'),
      end('b', 'B'),
      'forward',
    );
    expect(text).toBe('A#aaaaaaaaaaaa - B#bbbbbbbbbbbb');
  });

  it('updates the description in place', () => {
    const text = setRelationDescText(
      'A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb | old',
      end('a', 'A'),
      end('b', 'B'),
      'forward',
      'new',
    );
    expect(text).toBe('A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb | new');
  });
});

describe('relationsOfItem', () => {
  it('maps outgoing, incoming and both directions by id', () => {
    const text =
      '李长风#aaaaaaaaaaaa -> 老刀#bbbbbbbbbbbb | 师徒\n' +
      '苏晚#cccccccccccc - 李长风#aaaaaaaaaaaa | 旧识\n' +
      '老刀#bbbbbbbbbbbb -> 李长风#aaaaaaaaaaaa | 对手';
    const views = relationsOfItem(text, id('a'));

    expect(views).toEqual([
      { dir: 'out', other: '老刀', otherId: id('b'), desc: '师徒' },
      { dir: 'both', other: '苏晚', otherId: id('c'), desc: '旧识' },
      { dir: 'in', other: '老刀', otherId: id('b'), desc: '对手' },
    ]);
  });

  it('maps ownership to parent/child views', () => {
    const text =
      '张三#aaaaaaaaaaaa > 青云门#bbbbbbbbbbbb\n李四#cccccccccccc > 青云门#bbbbbbbbbbbb';
    expect(relationsOfItem(text, id('b'))).toEqual([
      { dir: 'parent', other: '张三', otherId: id('a'), desc: '' },
      { dir: 'parent', other: '李四', otherId: id('c'), desc: '' },
    ]);
    expect(relationsOfItem(text, id('a'))).toEqual([
      { dir: 'child', other: '青云门', otherId: id('b'), desc: '' },
    ]);
  });

  it('returns nothing for a card with no relation lines', () => {
    expect(relationsOfItem('A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb', id('z'))).toEqual([]);
  });
});
