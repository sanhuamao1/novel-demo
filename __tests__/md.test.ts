/**
 * @format
 */

import { hasUnsupportedSyntax } from '../src/lib/refs';
import {
  applyListContinuation,
  insertSnippet,
  lineStartOf,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
} from '../src/lib/mdInsert';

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
    expect(toggleUnordered('1. a\n2. b', { start: 0, end: 8 }).text).toBe('- a\n- b');
  });

  it('unifies a mixed selection to unordered when an ordered line is present', () => {
    expect(toggleUnordered('- a\n1. b', { start: 0, end: 8 }).text).toBe('- a\n- b');
  });
});

describe('toggleOrdered', () => {
  it('numbers a multi-line selection from one', () => {
    expect(toggleOrdered('a\nb\nc', { start: 0, end: 5 }).text).toBe('1. a\n2. b\n3. c');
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

describe('insertSnippet', () => {
  it('replaces the selection with a snippet', () => {
    const result = insertSnippet('abc', { start: 1, end: 2 }, 'XYZ');
    expect(result.text).toBe('aXYZc');
    expect(result.selection).toEqual({ start: 4, end: 4 });
  });
});

describe('hasUnsupportedSyntax', () => {
  it('returns null for supported markdown', () => {
    expect(hasUnsupportedSyntax('## 标题\n- 列表\n> 引用')).toBeNull();
  });

  it('treats tables as supported now', () => {
    expect(hasUnsupportedSyntax('| a | b |\n| --- | --- |\n| 1 | 2 |')).toBeNull();
  });

  it('detects images and html', () => {
    expect(hasUnsupportedSyntax('![图](a.png)')?.images).toBe(true);
    expect(hasUnsupportedSyntax('<div>x</div>')?.html).toBe(true);
  });
});
