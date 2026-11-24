const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/**
 * Generate a random id. Default length 12 (PLAN §3.4 / TECH §4 `lib/id.ts`).
 */
export function makeId(length: number = 12): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
  }
  return out;
}
