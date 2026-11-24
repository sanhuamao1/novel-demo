/**
 * @format
 */

import { fnv1a, normalizeForHash } from '../src/lib/hash';
import { formatWordCount } from '../src/lib/format';
import { PARAGRAPH_INDENT, applyParagraphIndent, isBlankBody, normalizeParagraphIndent } from '../src/lib/text';
import { relativeTime } from '../src/lib/time';
import { countWords } from '../src/lib/wordcount';

describe('countWords', () => {
  it('strips all whitespace before counting', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('  \n\t ')).toBe(0);
    expect(countWords('你好 世界')).toBe(4);
    expect(countWords('a b\nc')).toBe(3);
  });
});

describe('fnv1a', () => {
  it('is deterministic and 8 hex chars wide', () => {
    expect(fnv1a('moxia')).toBe(fnv1a('moxia'));
    expect(fnv1a('moxia')).toMatch(/^[0-9a-f]{8}$/);
    expect(fnv1a('moxia')).not.toBe(fnv1a('moxia!'));
  });

  it('normalizeForHash ignores trailing spaces and blank-line runs', () => {
    expect(normalizeForHash('a  \nb')).toBe('a\nb');
    expect(normalizeForHash('a\n\n\n\nb')).toBe('a\n\nb');
    expect(fnv1a(normalizeForHash('a  \nb'))).toBe(fnv1a(normalizeForHash('a\nb')));
  });
});

describe('relativeTime', () => {
  const now = Date.UTC(2026, 10, 24, 12, 0, 0);
  const ago = (ms: number) => now - ms;

  it('covers the buckets', () => {
    expect(relativeTime(ago(10 * 1000), now)).toBe('刚刚');
    expect(relativeTime(ago(5 * 60 * 1000), now)).toBe('5 分钟前');
    expect(relativeTime(ago(3 * 60 * 60 * 1000), now)).toBe('3 小时前');
    expect(relativeTime(ago(24 * 60 * 60 * 1000), now)).toBe('昨天');
    expect(relativeTime(ago(3 * 24 * 60 * 60 * 1000), now)).toBe('3 天前');
    expect(relativeTime(ago(30 * 24 * 60 * 60 * 1000), now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('formatWordCount', () => {
  it('formats thousands and 万 units', () => {
    expect(formatWordCount(0)).toBe('0');
    expect(formatWordCount(3204)).toBe('3,204');
    expect(formatWordCount(124000)).toBe('12.4万');
  });
});

describe('applyParagraphIndent', () => {
  it('indents a newline typed at the end of a paragraph', () => {
    const prev = `${PARAGRAPH_INDENT}第一段`;
    const next = `${prev}\n`;
    const result = applyParagraphIndent(prev, next);
    expect(result).not.toBeNull();
    expect(result!.text).toBe(`${prev}\n${PARAGRAPH_INDENT}`);
    expect(result!.cursor).toBe(result!.text.length);
  });

  it('indents a newline typed in the middle and keeps trailing text', () => {
    const prev = 'abc';
    const next = 'ab\nc';
    const result = applyParagraphIndent(prev, next);
    expect(result!.text).toBe(`ab\n${PARAGRAPH_INDENT}c`);
    expect(result!.cursor).toBe(2 + 1 + PARAGRAPH_INDENT.length);
  });

  it('does not touch normal typing', () => {
    expect(applyParagraphIndent('abc', 'abcd')).toBeNull();
    expect(applyParagraphIndent('', 'a')).toBeNull();
  });

  it('does not touch pasted multi-character text', () => {
    expect(applyParagraphIndent('abc', 'abc\ndef')).toBeNull();
  });
});

describe('isBlankBody', () => {
  it('treats empty and whitespace-only bodies as blank', () => {
    expect(isBlankBody('')).toBe(true);
    expect(isBlankBody(PARAGRAPH_INDENT)).toBe(true);
    expect(isBlankBody('\n\n')).toBe(true);
    expect(isBlankBody('文字')).toBe(false);
  });
});

describe('normalizeParagraphIndent', () => {
  it('indents the first line and each paragraph line', () => {
    expect(normalizeParagraphIndent('第一段\n第二段')).toBe(
      `${PARAGRAPH_INDENT}第一段\n${PARAGRAPH_INDENT}第二段`,
    );
  });

  it('is idempotent and keeps already-indented lines', () => {
    const once = normalizeParagraphIndent('第一段\n第二段');
    expect(normalizeParagraphIndent(once)).toBe(once);
  });

  it('leaves blank lines and the empty string untouched', () => {
    expect(normalizeParagraphIndent('')).toBe('');
    expect(normalizeParagraphIndent('a\n\nb')).toBe(
      `${PARAGRAPH_INDENT}a\n\n${PARAGRAPH_INDENT}b`,
    );
  });
});
