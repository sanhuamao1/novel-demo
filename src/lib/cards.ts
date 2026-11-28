/**
 * Cards payload parsing for the AI "cards" output format.
 *
 * The `## 输出要求` template for `output_cards` asks the model to return a
 * single JSON object `{ "items": [ ... ] }`. Only that shape is supported —
 * a single card must also live inside `items`.
 */

export type ParsedCard = {
  /** Category name as returned by the model (resolved to a real id at adopt time). */
  categoryName: string;
  title: string;
  contentMd: string;
};

export type CardsParseResult =
  | { ok: true; cards: ParsedCard[] }
  | { ok: false; reason: 'empty' | 'invalid' };

const UNTITLED = '未命名';

function stripFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```[a-zA-Z]*\s*\r?\n([\s\S]*?)\r?\n?```$/);
  return fenced ? fenced[1].trim() : trimmed;
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function sliceObject(text: string): string | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  return text.slice(start, end + 1);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isHeading(line: string): boolean {
  return /^#{1,6}\s/.test(line.trim());
}

function isBlank(line: string): boolean {
  return line.trim().length === 0;
}

/**
 * Last-resort cleanup for AI card bodies that copied the skeleton's menu:
 *   - drop lines with unfilled `{{...}}` placeholders
 *   - drop lines that kept multiple `□` (a menu, not an answer)
 *   - uncheck a lone `□` (the model picked one)
 *   - drop empty section headings and collapse blank lines
 * User-authored content never passes through here.
 */
export function sanitizeCardMarkdown(md: string): string {
  const kept: string[] = [];
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    if (/\{\{[^}]*\}\}/.test(line)) {
      continue;
    }
    const boxes = (line.match(/□/g) ?? []).length;
    if (boxes > 1) {
      continue;
    }
    kept.push(boxes === 1 ? line.replace(/□/g, '').replace(/[ \t]+$/, '') : line);
  }

  const withoutEmptyHeadings: string[] = [];
  for (let i = 0; i < kept.length; i++) {
    if (isHeading(kept[i])) {
      let j = i + 1;
      while (j < kept.length && isBlank(kept[j])) {
        j += 1;
      }
      if (j >= kept.length || isHeading(kept[j])) {
        continue;
      }
    }
    withoutEmptyHeadings.push(kept[i]);
  }

  const collapsed: string[] = [];
  for (const line of withoutEmptyHeadings) {
    if (isBlank(line) && collapsed.length > 0 && isBlank(collapsed[collapsed.length - 1])) {
      continue;
    }
    collapsed.push(line);
  }
  while (collapsed.length > 0 && isBlank(collapsed[0])) {
    collapsed.shift();
  }
  while (collapsed.length > 0 && isBlank(collapsed[collapsed.length - 1])) {
    collapsed.pop();
  }
  return collapsed.join('\n');
}

function normalizeCard(entry: unknown): ParsedCard | null {
  if (!entry || typeof entry !== 'object') {
    return null;
  }
  const source = entry as Record<string, unknown>;
  const categoryName = asString(
    source.categoryName ?? source.categoryId ?? source.category,
  ).trim();
  const title = asString(source.title).trim();
  const contentMd = sanitizeCardMarkdown(
    asString(source.contentMd ?? source.content).trim(),
  );
  if (!title && !contentMd) {
    return null;
  }
  return {
    categoryName,
    title: title || UNTITLED,
    contentMd,
  };
}

/** Parse a model reply into cards. Only `{ items: [...] }` is accepted. */export function parseCardsPayload(raw: string): CardsParseResult {
  const text = stripFence(raw ?? '');
  if (!text) {
    return { ok: false, reason: 'empty' };
  }

  let data = tryParse(text);
  if (data === undefined) {
    const sliced = sliceObject(text);
    if (sliced) {
      data = tryParse(sliced);
    }
  }
  if (!data || typeof data !== 'object') {
    return { ok: false, reason: 'invalid' };
  }

  const items = (data as { items?: unknown }).items;
  if (!Array.isArray(items)) {
    return { ok: false, reason: 'invalid' };
  }

  const cards: ParsedCard[] = [];
  for (const entry of items) {
    const card = normalizeCard(entry);
    if (card) {
      cards.push(card);
    }
  }
  return { ok: true, cards };
}
