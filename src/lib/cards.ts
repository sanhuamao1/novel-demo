/**
 * Cards payload parsing for the AI `cards` reply type.
 *
 * The model returns a single JSON object `{ "items": [ ... ] }` (wrapped in
 * the unified reply protocol's `{ type: 'cards', items }`). Only that shape is
 * supported — a single card must also live inside `items`.
 */

import { CARD_GUIDE_SENTINEL } from './cardModule';

export type ParsedCard = {
  /**
   * Existing card id the model wants to update. Only valid when it matches one
   * of the session's associated cards; otherwise the card is treated as new.
   * Absent = create a new card.
   */
  id?: string;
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

/**
 * Extract every complete top-level `{...}` object, aware of JSON strings and
 * escapes. A truncated object (never closed) is dropped so a half-streamed
 * second object can't swallow the first.
 */
function extractJsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) {
        start = i;
      }
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          out.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return out;
}

function hasItems(obj: Record<string, unknown>): boolean {
  return Array.isArray(obj.items);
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

/** Parenthetical fill-in hints the model copies from skeletons. */
const HINT_BODY = '选|勾选|参考|一句话|字以内|字数|必填|可多选|留空|可选|最多|删除|为准';

/** Strip hint parentheses at the end of a heading, e.g.「（最多选 3 项）」. */
function stripHeadingHint(line: string): string {
  return line.replace(new RegExp(`[（(][^）)]*(?:${HINT_BODY})[^）)]*[）)]\\s*$`), '').replace(/[ \t]+$/, '');
}

/** Strip hint parentheses sitting right before a colon, e.g.「关键词（5–7 个）：」. */
function stripLabelHint(line: string): string {
  return line.replace(new RegExp(`[（(][^）)]*(?:${HINT_BODY})[^）)]*[）)]\\s*(?=：)`), '');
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
    if (line.includes(CARD_GUIDE_SENTINEL)) {
      break;
    }
    if (/<!--[\s\S]*?-->/.test(line)) {
      continue;
    }
    if (/\{\{[^}]*\}\}/.test(line)) {
      continue;
    }
    const boxes = (line.match(/□/g) ?? []).length;
    if (boxes > 1) {
      continue;
    }
    const next = boxes === 1 ? line.replace(/□/g, '').replace(/[ \t]+$/, '') : line;
    kept.push(stripLabelHint(isHeading(next) ? stripHeadingHint(next) : next).replace(/[ \t]+$/, ''));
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
  const card: ParsedCard = {
    categoryName,
    title: title || UNTITLED,
    contentMd,
  };
  const id = asString(source.id).trim();
  if (id) {
    card.id = id;
  }
  return card;
}

/** Parse a model reply into cards. Only `{ items: [...] }` is accepted. */
export function parseCardsPayload(raw: string): CardsParseResult {
  const text = stripFence(raw ?? '');
  if (!text) {
    return { ok: false, reason: 'empty' };
  }

  let data = tryParse(text);
  if (data === undefined || typeof data !== 'object') {
    // Scan complete top-level objects; prefer the last one that has `items`
    // (a model may emit a draft then a final reply, or a truncated tail).
    let lastItems: unknown;
    let lastObject: unknown;
    for (const candidate of extractJsonObjects(text)) {
      const parsed = tryParse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        lastObject = parsed;
        if (hasItems(parsed as Record<string, unknown>)) {
          lastItems = parsed;
        }
      }
    }
    data = lastItems ?? lastObject;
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
