/**
 * @format
 */

import { tightenListMarkdown } from '../src/lib/mdNormalize';

describe('tightenListMarkdown', () => {
  it('collapses blank lines between list items', () => {
    const input = '- 身份：自由刺客\n\n- 年龄：28\n\n- 别名：Kael';
    expect(tightenListMarkdown(input)).toBe('- 身份：自由刺客\n- 年龄：28\n- 别名：Kael');
  });

  it('handles ordered and indented markers', () => {
    const input = '1. 甲\n\n2. 乙\n\n  - 子项\n\n  - 子项二';
    expect(tightenListMarkdown(input)).toBe('1. 甲\n2. 乙\n  - 子项\n  - 子项二');
  });

  it('keeps a blank line before ordinary paragraphs and headings', () => {
    expect(tightenListMarkdown('- 甲\n\n普通段落')).toBe('- 甲\n\n普通段落');
    expect(tightenListMarkdown('- 甲\n\n## 小节')).toBe('- 甲\n\n## 小节');
  });

  it('collapses multiple blank lines and whitespace-only lines', () => {
    expect(tightenListMarkdown('- 甲\n\n\n- 乙')).toBe('- 甲\n- 乙');
    expect(tightenListMarkdown('- 甲\n\u3000\n- 乙')).toBe('- 甲\n- 乙');
    expect(tightenListMarkdown('- 甲  \n   \n- 乙')).toBe('- 甲  \n- 乙');
  });

  it('keeps indentation so nested items stay nested', () => {
    expect(tightenListMarkdown('- 甲\n\n  - 子\n\n  - 子二')).toBe('- 甲\n  - 子\n  - 子二');
  });

  it('leaves an already-tight list untouched', () => {
    const input = '## 基础\n- 甲\n- 乙\n- 丙\n\n## 外貌\n文字';
    expect(tightenListMarkdown(input)).toBe(input);
  });
});
