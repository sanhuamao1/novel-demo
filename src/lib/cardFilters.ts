/**
 * Predicates / helpers for filtering cards by their Markdown body.
 *
 * Card attributes live in the body template (`- 字段：值`), so association
 * sources filter cards on demand (`CapabilitySource.filter`) instead of storing
 * redundant columns. Add new field readers / predicates here.
 */

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Read the value of a `- 字段：值` line from a card body.
 *
 * - Tolerates leading whitespace / list markers and full-width or half-width colons.
 * - Stops at whitespace or the `□` / `／` / `/` separators used by blank templates.
 * - Returns `null` when the field is missing or still an unfilled `□ …` template.
 */
export function readField(contentMd: string, label: string): string | null {
  const re = new RegExp(
    `(?:^|\\n)[ \\t]*[-*]?[ \\t]*${escapeRegExp(label)}[ \\t]*[：:][ \\t]*([^\\s□/／　]+)`,
  );
  const match = re.exec(contentMd);
  return match ? match[1] : null;
}

/** 角色类型：主角 / 配角 / 反派 (blank template → `null`). */
export function parseCharacterRole(contentMd: string): string | null {
  return readField(contentMd, '角色类型');
}

export function isProtagonist(contentMd: string): boolean {
  return parseCharacterRole(contentMd) === '主角';
}
