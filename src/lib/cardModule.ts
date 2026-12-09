/**
 * Card Module: a card skeleton's body template and its generation guide share a
 * single source string (now a `.md` file), separated by a trailing ```guide
 * fence.
 *
 *   - 围栏前 = 正文模板（进 DB 骨架 `md_templates`、手动新建预填、模型输出结构）
 *   - ```guide 围栏内 = 生成指引（只进提示词，永不写入卡片正文）
 *
 * Keeping them together means a single place to edit; `splitCardModule` derives
 * the two halves at module-load time so they can never drift.
 */

/** Opens the generation-guide block at the end of a skeleton. */
export const GUIDE_FENCE = '```guide';

/** Matches the opening ```` ```guide ```` fence line at the start of a line. */
const GUIDE_OPEN_RE = /^```guide\b[^\n]*$/m;
/** Matches a standalone closing fence line. */
const GUIDE_CLOSE_RE = /^```[ \t]*$/m;

export type CardModule = {
  key: string;
  name: string;
  /** Body template only (no guide). */
  template: string;
  /** Generation guide only (no template); empty when the card has no guide. */
  guide: string;
};

/**
 * Split a raw module string into `{ template, guide }`. A module without a
 * ```` ```guide ```` fence is all template. Whitespace on both ends of each half
 * is trimmed.
 */
export function splitCardModule(raw: string): { template: string; guide: string } {
  const normalized = raw.replace(/\r\n?/g, '\n');
  const open = GUIDE_OPEN_RE.exec(normalized);
  if (!open) {
    return { template: normalized.trim(), guide: '' };
  }
  const before = normalized.slice(0, open.index);
  const afterOpen = normalized.slice(open.index + open[0].length);
  const close = GUIDE_CLOSE_RE.exec(afterOpen);
  const guideBody = close ? afterOpen.slice(0, close.index) : afterOpen;
  return { template: before.trim(), guide: guideBody.trim() };
}
