/**
 * Paragraph indentation helpers for the chapter editor (中文正文首行缩进).
 * We use two full-width spaces, the conventional body-text indent.
 */

export const PARAGRAPH_INDENT = '\u3000\u3000';

export type IndentResult = {
  /** Text with the indent inserted right after the newline. */
  text: string;
  /** Cursor position placed after the inserted indent. */
  cursor: number;
};

/**
 * Detect a plain newline insertion (single char, at any position) and return
 * the text with a paragraph indent appended after it, plus the cursor offset.
 *
 * Only triggers when `next` is exactly `prev` with one `\n` inserted, so
 * paste, multi-char edits or replacements are left untouched. Returns null
 * when no indent should be applied.
 */
export function applyParagraphIndent(prev: string, next: string): IndentResult | null {
  if (next.length !== prev.length + 1) {
    return null;
  }

  const max = Math.min(prev.length, next.length);
  let insertAt = 0;
  while (insertAt < max && prev[insertAt] === next[insertAt]) {
    insertAt++;
  }

  if (next[insertAt] !== '\n') {
    return null;
  }

  // Confirm exactly one character was inserted (the rest is unchanged).
  if (next.slice(insertAt + 1) !== prev.slice(insertAt)) {
    return null;
  }

  const before = next.slice(0, insertAt + 1);
  const after = next.slice(insertAt + 1);
  return {
    text: before + PARAGRAPH_INDENT + after,
    cursor: insertAt + 1 + PARAGRAPH_INDENT.length,
  };
}

/** True when the body has no user content beyond whitespace/indent. */
export function isBlankBody(text: string): boolean {
  return text.trim().length === 0;
}

/**
 * Ensure every non-empty paragraph line starts with the paragraph indent.
 * Used when loading a chapter so the first line matches the paragraphs that
 * get indented on Enter — otherwise the opening line looks flush-left while
 * later paragraphs are indented. Idempotent: lines already indented are kept.
 */
export function normalizeParagraphIndent(text: string): string {
  if (!text) {
    return '';
  }
  return text
    .split('\n')
    .map(line => {
      if (line.trim().length === 0 || line.startsWith(PARAGRAPH_INDENT)) {
        return line;
      }
      return PARAGRAPH_INDENT + line;
    })
    .join('\n');
}
