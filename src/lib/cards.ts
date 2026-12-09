/**
 * Cards payload parsing for the AI `cards` reply type.
 *
 * The model returns a single JSON object `{ "items": [ ... ] }` (wrapped in
 * the unified reply protocol's `{ type: 'cards', items }`). Only that shape is
 * supported — a single card must also live inside `items`.
 */

import { GUIDE_FENCE } from './cardModule';
import { extractJsonObjects, stripFence, tryParseJson } from './looseJson';

export type ParsedCard = {
  /**
   * Existing card id to update, or a pre-generated id for a new card (stage ①).
   * An id that is not an existing card is written as a new card at adopt time.
   * Absent = create a new card with a generated id.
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
 *   - drop a leaked ```` ```guide ```` block (internal guide, never body)
 *   - drop lines with unfilled `{{...}}` placeholders
 *   - drop lines that kept multiple `□` (a menu, not an answer)
 *   - uncheck a lone `□` (the model picked one)
 *   - drop empty section headings and collapse blank lines
 * User-authored content never passes through here.
 */
export function sanitizeCardMarkdown(md: string): string {
  const kept: string[] = [];
  let inGuide = false;
  for (const line of md.replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = line.trim();
    if (inGuide) {
      if (/^```[ \t]*$/.test(trimmed)) {
        inGuide = false;
      }
      continue;
    }
    if (trimmed.startsWith(GUIDE_FENCE)) {
      inGuide = true;
      continue;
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

  let data = tryParseJson(text);
  if (data === undefined || typeof data !== 'object') {
    // Scan complete top-level objects; prefer the last one that has `items`
    // (a model may emit a draft then a final reply, or a truncated tail).
    let lastItems: unknown;
    let lastObject: unknown;
    for (const candidate of extractJsonObjects(text)) {
      const parsed = tryParseJson(candidate);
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
