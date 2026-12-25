/**
 * Card shape for the AI `emit_cards` tool output: the model submits a list of
 * cards as tool arguments, which `toParsedCards` normalizes into `ParsedCard`s.
 */

import { GUIDE_FENCE } from './cardModule';

export type ParsedCard = {
  /**
   * Existing card id to update, or a pre-generated id for a new card (stage ①).
   * An id that is not an existing card is written as a new card at adopt time.
   * Absent = create a new card with a generated id.
   */
  id?: string;
  /** 本轮关联建议引用的临时键，不写入卡片。 */
  draftKey?: string;
  /** 新叙事线的结构化初态。 */
  initialState?: string;
  /** Category name as returned by the model (resolved to a real id at adopt time). */
  categoryName: string;
  title: string;
  contentMd: string;
};

const UNTITLED = '未命名';

/** New AI drafts must supply a real title; the fallback is only for old metadata. */
export function hasUsableCardTitle(title: unknown): title is string {
  return typeof title === 'string' && !!title.trim() && title.trim() !== UNTITLED;
}

const NARRATIVE_CATEGORY_NAMES = new Set(['目标线', '关系线', '成长线', '悬疑线', '世界线', '主题线']);

export function isNarrativeCategoryName(name: unknown): boolean {
  return typeof name === 'string' && NARRATIVE_CATEGORY_NAMES.has(name.trim());
}

export function hasNarrativeIdentityField(contentMd: string): boolean {
  return /^[ \t]*[-*][ \t]*(?:\*\*)?(?:线名|线类型)(?:\*\*)?[ \t]*[：:]/m.test(contentMd);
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

export function normalizeCard(entry: unknown): ParsedCard | null {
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
  const initialState = asString(source.initialState).trim();
  if (initialState) card.initialState = initialState;
  const draftKey = asString(source.draftKey).trim();
  if (draftKey) card.draftKey = draftKey;
  const id = asString(source.id).trim();
  if (id) {
    card.id = id;
  }
  return card;
}

/**
 * Normalize a raw `items` array (as carried by the `emit_cards` tool arguments)
 * into `ParsedCard`s, dropping entries that have neither a title nor a body.
 */
export function toParsedCards(items: unknown): ParsedCard[] {
  if (!Array.isArray(items)) {
    return [];
  }
  const cards: ParsedCard[] = [];
  for (const entry of items) {
    const card = normalizeCard(entry);
    if (card) {
      cards.push(card);
    }
  }
  return cards;
}
