/**
 * Card Module: a card skeleton's body template and its generation guide share a
 * single source string, separated by `CARD_GUIDE_MARKER`.
 *
 *   - 标记前 = 正文模板（进 DB 骨架 `md_templates`、手动新建预填、模型输出结构）
 *   - 标记后 = 生成指引（只进提示词，永不写入卡片正文）
 *
 * Keeping them together means a single place to edit; `splitCardModule` derives
 * the two halves at module-load time so they can never drift.
 */

/** Separates the body template from the generation guide inside a raw module. */
export const CARD_GUIDE_MARKER = '<!-- 生成指引（内部判断，禁止写入正文） -->';

/**
 * Every guide starts with this sentinel line. `sanitizeCardMarkdown` truncates a
 * card body at the first line containing it, so a leaked guide can never reach
 * a card. New modules are protected automatically as long as their guide (after
 * the marker) begins with this sentinel.
 */
export const CARD_GUIDE_SENTINEL = '【生成指引】';

export type CardModule = {
  key: string;
  name: string;
  /** Body template only (no guide). */
  template: string;
  /** Generation guide only (no template); empty when the card has no guide. */
  guide: string;
};

/**
 * Split a raw module string into `{ template, guide }`. A module without the
 * marker is all template. Whitespace on both ends of each half is trimmed.
 */
export function splitCardModule(raw: string): { template: string; guide: string } {
  const index = raw.indexOf(CARD_GUIDE_MARKER);
  if (index < 0) {
    return { template: raw.trim(), guide: '' };
  }
  return {
    template: raw.slice(0, index).trim(),
    guide: raw.slice(index + CARD_GUIDE_MARKER.length).trim(),
  };
}
