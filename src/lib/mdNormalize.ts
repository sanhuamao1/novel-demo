const LIST_ITEM = '[ \\t\\u00a0\\u3000]*(?:[-*+]|\\d+[.)])[ \\t\\u00a0\\u3000]+';

/**
 * Models often put a blank line between list items. Markdown then treats the
 * list as "loose" and each bullet renders as its own padded paragraph, which
 * looks far too airy. Collapse blank lines that sit *between list items* so the
 * list stays tight. Indentation (nesting) and blank lines before ordinary
 * text/headings are preserved.
 */
export function tightenListMarkdown(md: string): string {
  const re = new RegExp(
    `^(${LIST_ITEM}[^\\r\\n]*)(?:\\r?\\n[^\\S\\r\\n]*(?=\\r?\\n))+\\r?\\n(?=${LIST_ITEM})`,
    'gm',
  );
  return md.replace(re, '$1\n');
}
