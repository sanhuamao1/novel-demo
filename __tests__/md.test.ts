/**
 * @format
 */

import {
  demoteRefs,
  escapeName,
  findRefs,
  hasUnsupportedSyntax,
  insertRef,
  maskRefs,
  removeRef,
  resolveRefNames,
  rewriteName,
  unescapeName,
} from '../src/lib/refs';
import {
  applyListContinuation,
  insertSnippet,
  lineStartOf,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
} from '../src/lib/mdInsert';
import { rewriteRelationName } from '../src/lib/relations';

describe('lineStartOf', () => {
  it('finds the start of the line containing an index', () => {
    expect(lineStartOf('abc\ndef', 0)).toBe(0);
    expect(lineStartOf('abc\ndef', 1)).toBe(0);
    expect(lineStartOf('abc\ndef', 3)).toBe(0);
    expect(lineStartOf('abc\ndef', 4)).toBe(4);
    expect(lineStartOf('abc\ndef', 7)).toBe(4);
    expect(lineStartOf('abc\ndef', 99)).toBe(4);
  });
});

describe('toggleHeading', () => {
  it('adds a heading at the line start and keeps the cursor offset', () => {
    const result = toggleHeading('hello', { start: 2, end: 2 }, 2);
    expect(result.text).toBe('## hello');
    expect(result.selection).toEqual({ start: 5, end: 5 });
  });

  it('removes the same-level heading', () => {
    const result = toggleHeading('## hello', { start: 5, end: 5 }, 2);
    expect(result.text).toBe('hello');
    expect(result.selection).toEqual({ start: 2, end: 2 });
  });

  it('replaces a different heading level', () => {
    expect(toggleHeading('### hello', { start: 0, end: 0 }, 2).text).toBe('## hello');
    expect(toggleHeading('## hello', { start: 0, end: 0 }, 3).text).toBe('### hello');
  });

  it('applies per line for a multi-line selection', () => {
    const result = toggleHeading('a\nb', { start: 0, end: 3 }, 2);
    expect(result.text).toBe('## a\n## b');
    expect(result.selection).toEqual({ start: 3, end: 9 });
  });

  it('places the caret to the right of the inserted marker on an empty line', () => {
    const result = toggleHeading('', { start: 0, end: 0 }, 2);
    expect(result.text).toBe('## ');
    expect(result.selection).toEqual({ start: 3, end: 3 });
  });

  it('inserts on a new line when the current line already has content', () => {
    const result = toggleHeading('abc', { start: 3, end: 3 }, 2);
    expect(result.text).toBe('abc\n## ');
    expect(result.selection).toEqual({ start: 7, end: 7 });
  });

  it('toggles each line independently when levels differ', () => {
    const result = toggleHeading('## a\nb', { start: 0, end: 6 }, 2);
    expect(result.text).toBe('a\n## b');
    expect(result.selection).toEqual({ start: 0, end: 6 });
  });
});

describe('toggleUnordered', () => {
  it('adds and removes an unordered prefix', () => {
    expect(toggleUnordered('foo', { start: 0, end: 0 }).text).toBe('- foo');
    expect(toggleUnordered('- foo', { start: 2, end: 2 }).text).toBe('foo');
  });

  it('inserts on a new line when the line has content and the caret is at the end', () => {
    const result = toggleUnordered('abc', { start: 3, end: 3 });
    expect(result.text).toBe('abc\n- ');
    expect(result.selection).toEqual({ start: 6, end: 6 });
  });

  it('converts an ordered list to unordered', () => {
    const result = toggleUnordered('1. a\n2. b', { start: 0, end: 8 });
    expect(result.text).toBe('- a\n- b');
  });

  it('unifies a mixed selection to unordered when an ordered line is present', () => {
    expect(toggleUnordered('- a\n1. b', { start: 0, end: 8 }).text).toBe('- a\n- b');
  });
});

describe('toggleOrdered', () => {
  it('numbers a multi-line selection from one', () => {
    const result = toggleOrdered('a\nb\nc', { start: 0, end: 5 });
    expect(result.text).toBe('1. a\n2. b\n3. c');
  });

  it('removes the prefix when every line is already ordered', () => {
    const text = '1. a\n2. b\n3. c';
    expect(toggleOrdered(text, { start: 0, end: text.length }).text).toBe('a\nb\nc');
  });

  it('converts an unordered list to ordered', () => {
    expect(toggleOrdered('- a\n- b', { start: 0, end: 7 }).text).toBe('1. a\n2. b');
  });

  it('renumbers a mixed selection to ordered', () => {
    expect(toggleOrdered('- a\n1. b', { start: 0, end: 8 }).text).toBe('1. a\n2. b');
  });
});

describe('applyListContinuation', () => {
  it('continues an unordered list item', () => {
    const result = applyListContinuation('- a', '- a\n');
    expect(result?.text).toBe('- a\n- ');
    expect(result?.selection).toEqual({ start: 6, end: 6 });
  });

  it('continues an ordered list item with the next number', () => {
    const result = applyListContinuation('1. a', '1. a\n');
    expect(result?.text).toBe('1. a\n2. ');
    expect(result?.selection).toEqual({ start: 8, end: 8 });
  });

  it('drops an empty unordered marker to exit the list', () => {
    const result = applyListContinuation('- ', '- \n');
    expect(result?.text).toBe('\n');
    expect(result?.selection).toEqual({ start: 0, end: 0 });
  });

  it('ignores non-list lines and multi-char edits', () => {
    expect(applyListContinuation('abc', 'abc\n')).toBeNull();
    expect(applyListContinuation('- a', '- a\nx')).toBeNull();
  });
});

describe('insertRef / insertSnippet', () => {
  it('inserts a ref token and places the cursor after it', () => {
    const result = insertRef('hi', { start: 1, end: 1 }, 'abcd1234', '苏晚');
    expect(result.text).toBe('h[[c:abcd1234|苏晚]]i');
    expect(result.selection).toEqual({
      start: 1 + '[[c:abcd1234|苏晚]]'.length,
      end: 1 + '[[c:abcd1234|苏晚]]'.length,
    });
  });

  it('replaces the selection with a snippet', () => {
    const result = insertSnippet('abc', { start: 1, end: 2 }, 'XYZ');
    expect(result.text).toBe('aXYZc');
    expect(result.selection).toEqual({ start: 4, end: 4 });
  });
});

describe('refs escaping', () => {
  it('round-trips names containing pipe, bracket and backslash', () => {
    const name = 'a|b]c\\d';
    const escaped = escapeName(name);
    expect(escaped).toBe('a\\|b\\]c\\\\d');
    expect(unescapeName(escaped)).toBe(name);
  });
});

describe('findRefs', () => {
  it('finds refs and decodes escaped names', () => {
    const md = '见 [[c:abcd1234|苏晚]] 和 [[c:efgh5678|老刀\\|师父]]。';
    const refs = findRefs(md);
    expect(refs).toHaveLength(2);
    expect(refs[0]).toMatchObject({ id: 'abcd1234', name: '苏晚', start: 2 });
    expect(refs[1]).toMatchObject({ id: 'efgh5678', name: '老刀|师父' });
    expect(md.slice(refs[0].start, refs[0].end)).toBe('[[c:abcd1234|苏晚]]');
  });

  it('returns an empty array for plain text', () => {
    expect(findRefs('没有关联')).toEqual([]);
  });
});

describe('removeRef', () => {
  it('cuts the source segment', () => {
    const md = 'A[[c:abcd1234|苏晚]]B';
    const ref = findRefs(md)[0];
    expect(removeRef(md, ref.start, ref.end)).toBe('AB');
  });
});

describe('rewriteName', () => {
  it('rewrites every ref with the id and leaves others alone', () => {
    const md = '[[c:abcd1234|苏晚]] 和 [[c:abcd1234|小晚]] 以及 [[c:efgh5678|老刀]]';
    const result = rewriteName(md, 'abcd1234', '苏晚晚');
    expect(result.count).toBe(2);
    expect(result.md).toBe(
      '[[c:abcd1234|苏晚晚]] 和 [[c:abcd1234|苏晚晚]] 以及 [[c:efgh5678|老刀]]',
    );
  });

  it('returns the same text when the id is absent', () => {
    const md = '[[c:efgh5678|老刀]]';
    expect(rewriteName(md, 'abcd1234', 'x')).toEqual({ md, count: 0 });
  });
});

describe('demoteRefs', () => {
  it('replaces refs with plain fallback text', () => {
    const md = '见 [[c:abcd1234|苏晚]]。';
    const result = demoteRefs(md, 'abcd1234', '苏晚');
    expect(result).toEqual({ md: '见 苏晚。', count: 1 });
  });
});

describe('maskRefs / resolveRefNames', () => {
  it('masks refs with placeholders and keeps offsets', () => {
    const md = 'A[[c:abcd1234|苏晚]]B';
    const { masked, map } = maskRefs(md);
    expect(masked).not.toContain('[[');
    expect(map).toHaveLength(1);
    expect(map[0]).toMatchObject({ id: 'abcd1234', name: '苏晚', start: 1, end: md.length - 1 });
    expect(masked).toBe(`A${map[0].token}B`);
  });

  it('resolves display names from the latest title map', () => {
    const md = '[[c:abcd1234|旧名]]';
    expect(resolveRefNames(md, new Map([['abcd1234', '新名']]))).toBe(
      '[[c:abcd1234|新名]]',
    );
    expect(resolveRefNames(md, new Map())).toBe(md);
  });
});

describe('hasUnsupportedSyntax', () => {
  it('returns null for supported markdown', () => {
    expect(hasUnsupportedSyntax('## 标题\n- 列表\n> 引用')).toBeNull();
  });

  it('detects tables, images and html', () => {
    expect(hasUnsupportedSyntax('| a | b |\n| --- | --- |\n| 1 | 2 |')).toEqual({
      tables: true,
      images: false,
      html: false,
    });
    expect(hasUnsupportedSyntax('![图](a.png)')?.images).toBe(true);
    expect(hasUnsupportedSyntax('<div>x</div>')?.html).toBe(true);
  });
});

describe('rewriteRelationName', () => {
  it('rewrites participants and counts occurrences', () => {
    const text = '李长风 -> 老刀 | 师徒\n李长风 - 苏晚 | 旧识\n落雁城 - 铁匠铺';
    const result = rewriteRelationName(text, '李长风', '李长风X');
    expect(result.count).toBe(2);
    expect(result.text).toBe(
      '李长风X -> 老刀 | 师徒\n李长风X - 苏晚 | 旧识\n落雁城 - 铁匠铺',
    );
  });

  it('does not touch descriptions or comments', () => {
    const text = '李长风 - 苏晚 | 李长风是苏晚的师父\n# 李长风 - 某人';
    const result = rewriteRelationName(text, '李长风', '李长风X');
    expect(result.count).toBe(1);
    expect(result.text).toBe('李长风X - 苏晚 | 李长风是苏晚的师父\n# 李长风 - 某人');
  });

  it('leaves unknown lines untouched', () => {
    const text = '随便一行\n\n落雁城 - 铁匠铺';
    expect(rewriteRelationName(text, '李长风', '李长风X')).toEqual({ text, count: 0 });
  });
});
