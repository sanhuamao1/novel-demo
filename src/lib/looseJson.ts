/**
 * Shared helpers for parsing loose, model-generated JSON.
 *
 * Model output is not guaranteed to be clean JSON: it may be wrapped in a code
 * fence, prefixed with reasoning text, or contain several concatenated objects
 * (a draft followed by a final answer). Both the unified reply parser and the
 * cards payload parser use these helpers so their tolerance can never drift.
 */

/** Strip a single surrounding ``` fence (with optional language tag). */
export function stripFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```[a-zA-Z]*\s*\r?\n([\s\S]*?)\r?\n?```$/);
  return fenced ? fenced[1].trim() : trimmed;
}

export function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Extract every *complete* top-level `{...}` object in `text`, using brace
 * matching that is aware of JSON strings and escapes. A truncated object (never
 * closed) is dropped, so a half-streamed second object can't swallow the first.
 */
export function extractJsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) {
        start = i;
      }
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          out.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return out;
}
