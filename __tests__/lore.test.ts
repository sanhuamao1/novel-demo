/**
 * @format
 */

import { iconFor } from '../src/lib/categoryIcon';
import { previewText, stripMarkdown } from '../src/lib/plaintext';

describe('stripMarkdown', () => {
  it('strips headings, list markers and emphasis', () => {
    expect(stripMarkdown('## 标题\n- 要点：**加粗**')).toBe('标题\n要点：加粗');
    expect(stripMarkdown('> 引用\n1. 第一')).toBe('引用\n第一');
    expect(stripMarkdown('---\n正文')).toBe('\n正文');
  });

  it('resolves card refs to their display name', () => {
    expect(stripMarkdown('见 [[c:8f3a|苏晚]]。')).toBe('见 苏晚。');
  });
});

describe('previewText', () => {
  it('collapses whitespace to a single line', () => {
    expect(previewText('## 标题\n\n正文内容')).toBe('标题 正文内容');
    expect(previewText('')).toBe('');
  });

  it('truncates past the limit with an ellipsis', () => {
    const long = 'a'.repeat(70);
    const out = previewText(long, 60);
    expect(out).toBe(`${'a'.repeat(60)}…`);
    expect(previewText(long, 70)).toBe(long);
  });
});

describe('iconFor', () => {
  it('prefers the stored icon key', () => {
    expect(iconFor({ icon: 'star', builtin_key: 'character' })).toBe('star');
  });

  it('falls back to the preset key then generic', () => {
    expect(iconFor({ icon: '', builtin_key: 'character' })).toBe('user');
    expect(iconFor({ icon: '', builtin_key: null })).toBe('file');
  });
});
