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

function normalizeCard(entry: unknown): ParsedCard | null {
  if (!entry || typeof entry !== 'object') {
    return null;
  }
  const source = entry as Record<string, unknown>;
  const categoryName = asString(
    source.categoryName ?? source.categoryId ?? source.category,
  ).trim();
  const title = asString(source.title).trim();
  const contentMd = asString(source.contentMd ?? source.content).trim();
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
