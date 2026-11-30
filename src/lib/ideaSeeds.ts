/** Leading list markers / quotes the model may add despite instructions. */
const PREFIX_RE = /^\s*(?:[-*•·]|\d+[.、)]|[（(]\d+[）)])\s*/;
const QUOTES = /^["“「『'‘]+|["”」』'’]+$/g;

/**
 * Parse one-line story ideas from a raw model reply: split on newlines, strip
 * list prefixes/quotes, drop empties and duplicates, keep at most `count`.
 */
export function parseSeeds(raw: string, count: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of (raw ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const cleaned = line.replace(PREFIX_RE, '').replace(QUOTES, '').replace(/[ \t]+$/, '').trim();
    if (!cleaned || seen.has(cleaned)) {
      continue;
    }
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= count) {
      break;
    }
  }
  return out;
}
