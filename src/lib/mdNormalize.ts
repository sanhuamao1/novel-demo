const LIST_ITEM = '[ \\t\\u00a0\\u3000]*(?:[-*+]|\\d+[.)])[ \\t\\u00a0\\u3000]+';
const LOOSE_LIST_RE = new RegExp(
  `^(${LIST_ITEM}[^\\r\\n]*)(?:\\r?\\n[^\\S\\r\\n]*(?=\\r?\\n))+\\r?\\n(?=${LIST_ITEM})`,
  'gm',
);
/** A blank (possibly whitespace-only) line — only then can list items be loose. */
const BLANK_LINE_RE = /\r?\n[^\S\r\n]*\r?\n/;

/**
 * Models often put a blank line between list items. Markdown then treats the
 * list as "loose" and each bullet renders as its own padded paragraph, which
 * looks far too airy. Collapse blank lines that sit *between list items* so the
 * list stays tight. Indentation (nesting) and blank lines before ordinary
 * text/headings are preserved.
 */
export function tightenListMarkdown(md: string): string {
  if (!BLANK_LINE_RE.test(md)) {
    return md;
  }
  LOOSE_LIST_RE.lastIndex = 0;
  return md.replace(LOOSE_LIST_RE, '$1\n');
}
