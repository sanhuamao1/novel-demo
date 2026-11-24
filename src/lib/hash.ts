/* eslint-disable no-bitwise */
/**
 * FNV-1a 32-bit hash (TECH §2.1 / §8). Used to dedupe chapter snapshots.
 * Returns an unsigned 32-bit integer rendered as a hex string.
 */
export function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Normalize before hashing so trivial whitespace-only edits don't create a
 * new snapshot: trim trailing spaces per line and collapse blank runs.
 */
export function normalizeForHash(text: string): string {
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
