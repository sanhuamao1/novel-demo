/**
 * Word count for chapter bodies (TECH §7): strip all whitespace then count
 * code units. Matches the rule used by the editor and snapshots.
 */
export function countWords(text: string): number {
  if (!text) {
    return 0;
  }
  return text.replace(/\s/g, '').length;
}
