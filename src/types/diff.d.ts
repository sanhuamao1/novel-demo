/**
 * Minimal local typings for `diff@5.2.0` (CJS, ships no types). Only the
 * functions used by `lib/diff.ts` are declared; do not install `@types/diff`
 * (version mismatch risk — see docs/M6.md §L.1).
 */
declare module 'diff' {
  export type Change = {
    value: string;
    added?: boolean;
    removed?: boolean;
    count?: number;
  };

  export function diffLines(oldStr: string, newStr: string): Change[];
  export function diffChars(oldStr: string, newStr: string): Change[];
}
