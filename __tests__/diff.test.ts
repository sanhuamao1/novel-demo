/**
 * @format
 */

import { applyDiff, buildDiff, type ChangeBlock, type Segment } from '../src/lib/diff';

function onlyChange(segments: Segment[]): ChangeBlock {
  const change = segments.find(segment => segment.kind === 'change');
  if (!change || change.kind !== 'change') {
    throw new Error('expected a change segment');
  }
  return change.block;
}

describe('buildDiff', () => {
  it('returns an empty list for identical text', () => {
    expect(buildDiff('same\ntext', 'same\ntext')).toEqual([]);
    expect(buildDiff('', '')).toEqual([]);
  });

  it('builds equal + change + equal for a single-line replacement', () => {
    const segments = buildDiff('a\nb\nc', 'a\nB\nc');

    expect(segments.map(segment => segment.kind)).toEqual(['equal', 'change', 'equal']);
    expect(segments[0]).toEqual({ kind: 'equal', lines: ['a'] });
    expect(segments[2]).toEqual({ kind: 'equal', lines: ['c'] });

    const block = onlyChange(segments);
    expect(block.oldLines).toEqual(['b']);
    expect(block.newLines).toEqual(['B']);
  });

  it('handles pure additions and deletions', () => {
    const added = buildDiff('', 'x\ny');
    const addBlock = onlyChange(added);
    expect(addBlock.oldLines).toEqual([]);
    expect(addBlock.newLines).toEqual(['x', 'y']);
    expect(addBlock.inline.new).toEqual([[[0, 1]], [[0, 1]]]);

    const deleted = buildDiff('x', '');
    const delBlock = onlyChange(deleted);
    expect(delBlock.oldLines).toEqual(['x']);
    expect(delBlock.newLines).toEqual([]);
    expect(delBlock.inline.old).toEqual([[[0, 1]]]);
  });

  it('keeps equal runs of 3 as-is and folds runs of 4', () => {
    const three = buildDiff('a\nb\nc\nX', 'a\nb\nc\nY');
    expect(three[0]).toEqual({ kind: 'equal', lines: ['a', 'b', 'c'] });

    const four = buildDiff('a\nb\nc\nd\nX', 'a\nb\nc\nd\nY');
    expect(four[0]).toEqual({ kind: 'equal', lines: ['a'] });
    expect(four[1]).toEqual({ kind: 'collapsed', count: 2, lines: ['b', 'c'] });
    expect(four[2]).toEqual({ kind: 'equal', lines: ['d'] });
    expect(four[3].kind).toBe('change');
  });

  it('collapses an 8-line equal run into 1 + 6 + 1', () => {
    const oldText = 'a\nb\nc\nd\ne\nf\ng\nh\nX';
    const newText = 'a\nb\nc\nd\ne\nf\ng\nh\nY';
    const segments = buildDiff(oldText, newText);

    expect(segments[1]).toEqual({
      kind: 'collapsed',
      count: 6,
      lines: ['b', 'c', 'd', 'e', 'f', 'g'],
    });
  });

  it('computes inline ranges for paired lines', () => {
    const segments = buildDiff('hello world', 'hello brave world');
    const block = onlyChange(segments);

    expect(block.inline.old).toEqual([[]]);
    expect(block.inline.new).toEqual([[[6, 12]]]);
  });

  it('computes multiple inline ranges on one line', () => {
    const block = onlyChange(buildDiff('abcde', 'aXcYe'));

    expect(block.inline.old).toEqual([[[1, 2], [3, 4]]]);
    expect(block.inline.new).toEqual([[[1, 2], [3, 4]]]);
  });

  it('pairs by index and marks extra lines as full-line ranges', () => {
    const block = onlyChange(buildDiff('one\ntwo', 'one\nTWO\nthree'));

    expect(block.oldLines).toEqual(['two']);
    expect(block.newLines).toEqual(['TWO', 'three']);
    expect(block.inline.old).toEqual([[[0, 3]]]);
    expect(block.inline.new).toEqual([[[0, 3]], [[0, 5]]]);
  });

  it('produces stable ids for the same input', () => {
    const a = onlyChange(buildDiff('a\nb\nc', 'a\nB\nc'));
    const b = onlyChange(buildDiff('a\nb\nc', 'a\nB\nc'));
    expect(a.id).toBe(b.id);
  });

  it('keeps blank lines without trimming', () => {
    const segments = buildDiff('a\n\nb', 'a\n\nb\n\nc');
    expect(segments[0]).toEqual({ kind: 'equal', lines: ['a', ''] });
  });
});

describe('applyDiff', () => {
  const oldText = 'a\nb\nc\nd\nX\ne';
  const newText = 'a\nb\nc\nd\nY\ne';

  it('reconstructs the old text when nothing is applied', () => {
    expect(applyDiff(buildDiff(oldText, newText), new Set())).toBe(oldText);
  });

  it('reconstructs the new text when all is applied', () => {
    expect(applyDiff(buildDiff(oldText, newText), 'all')).toBe(newText);
  });

  it('applies only selected blocks', () => {
    const segments = buildDiff(oldText, newText);
    const block = onlyChange(segments);

    expect(applyDiff(segments, new Set([block.id]))).toBe(newText);
    expect(applyDiff(segments, new Set(['other']))).toBe(oldText);
  });

  it('handles pure additions / deletions / empty inputs', () => {
    expect(applyDiff(buildDiff('', 'x'), 'all')).toBe('x');
    expect(applyDiff(buildDiff('x', ''), new Set())).toBe('x');
    expect(applyDiff(buildDiff('', 'x'), new Set())).toBe('');
  });
});
