import { parseAliases } from './aliases';

export type MentionTarget = {
  id: string;
  title: string;
  categoryName: string;
  aliases: string[];
};

export type MentionMatch = {
  mentionText: string;
  occurrenceCount: number;
  candidates: MentionTarget[];
};

export type MentionSelection = {
  /** The literal text written in the body (card title or alias). */
  text: string;
  targetId: string;
};

export type MentionToken = {
  token: string;
  id: string;
  name: string;
  start: number;
  end: number;
};

export type MentionRowLike = {
  mention_text: string;
  target_item_id: string;
};

type Range = { start: number; end: number };

const ASCII_WORD = /[A-Za-z0-9_]/;
const CODE_FENCE_RE = /```[\s\S]*?(?:```|$)/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;

function codeRanges(text: string): Range[] {
  const ranges: Range[] = [];
  const collect = (re: RegExp) => {
    re.lastIndex = 0;
    let match: RegExpExecArray | null = re.exec(text);
    while (match !== null) {
      if (match[0].length > 0) {
        ranges.push({ start: match.index, end: match.index + match[0].length });
      }
      match = re.exec(text);
    }
  };
  collect(CODE_FENCE_RE);
  collect(INLINE_CODE_RE);
  return ranges;
}

function overlaps(ranges: Range[], start: number, end: number): boolean {
  for (const range of ranges) {
    if (start < range.end && end > range.start) {
      return true;
    }
  }
  return false;
}

function boundaryOk(text: string, start: number, end: number, term: string): boolean {
  if (ASCII_WORD.test(term[0] ?? '')) {
    const prev = start > 0 ? text[start - 1] : '';
    if (prev && ASCII_WORD.test(prev)) {
      return false;
    }
  }
  if (ASCII_WORD.test(term[term.length - 1] ?? '')) {
    const next = end < text.length ? text[end] : '';
    if (next && ASCII_WORD.test(next)) {
      return false;
    }
  }
  return true;
}

/** Find every free occurrence of one term, skipping code and overlaps. */
function findOccurrences(
  text: string,
  term: string,
  blocked: Range[],
  firstOnly = false,
): { start: number; end: number }[] {
  const found: { start: number; end: number }[] = [];
  if (!term) {
    return found;
  }
  let from = 0;
  while (from <= text.length - term.length) {
    const idx = text.indexOf(term, from);
    if (idx === -1) {
      break;
    }
    const end = idx + term.length;
    if (
      boundaryOk(text, idx, end, term) &&
      !overlaps(blocked, idx, end)
    ) {
      found.push({ start: idx, end });
      blocked.push({ start: idx, end });
      if (firstOnly) {
        break;
      }
      from = end;
    } else {
      from = idx + 1;
    }
  }
  return found;
}

/** Card title + aliases grouped by literal match term. */
export function buildTermMap(targets: MentionTarget[]): Map<string, MentionTarget[]> {
  const map = new Map<string, MentionTarget[]>();
  const add = (term: string, target: MentionTarget) => {
    const key = term.trim();
    if (!key) {
      return;
    }
    const list = map.get(key) ?? [];
    if (!list.some(item => item.id === target.id)) {
      list.push(target);
    }
    map.set(key, list);
  };
  for (const target of targets) {
    add(target.title, target);
    for (const alias of target.aliases) {
      add(alias, target);
    }
  }
  return map;
}

/** Count non-blocked occurrences without mutating `blocked`. */
function countOccurrencesIn(text: string, term: string, blocked: Range[]): number {
  if (!term || !text.includes(term)) {
    return 0;
  }
  let count = 0;
  let from = 0;
  while (from <= text.length - term.length) {
    const idx = text.indexOf(term, from);
    if (idx === -1) {
      break;
    }
    const end = idx + term.length;
    if (boundaryOk(text, idx, end, term) && !overlaps(blocked, idx, end)) {
      count += 1;
      from = end;
    } else {
      from = idx + 1;
    }
  }
  return count;
}

export function countTermOccurrences(text: string, term: string): number {
  if (!text || !term || !text.includes(term)) {
    return 0;
  }
  return countOccurrencesIn(text, term, codeRanges(text));
}

/**
 * Scan a body for card titles / aliases. Longest term wins; code blocks, code
 * spans and ASCII word fragments are skipped; each distinct matched text is
 * returned once with its candidate cards (more than one = ambiguous).
 */
export function findMentionMatches(body: string, targets: MentionTarget[]): MentionMatch[] {
  if (!body || targets.length === 0) {
    return [];
  }
  const termMap = buildTermMap(targets);
  const blocked = codeRanges(body);
  const terms = Array.from(termMap.keys()).sort((a, b) => b.length - a.length || a.localeCompare(b));
  const found: (MentionMatch & { first: number })[] = [];

  for (const term of terms) {
    const hits = findOccurrences(body, term, blocked);
    if (hits.length === 0) {
      continue;
    }
    found.push({
      mentionText: term,
      occurrenceCount: hits.length,
      candidates: termMap.get(term) ?? [],
      first: hits[0].start,
    });
  }

  return found
    .sort((a, b) => a.first - b.first)
    .map(({ first: _first, ...match }) => match);
}

/** Aliases written in the standard skeleton field (`别名` / `组织别名`). */
export function parseBodyAliases(contentMd: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const rawLine of (contentMd ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const match = /^\s*(?:[-*+]\s*)?(?:组织)?别名\s*[:：]\s*(.*)$/.exec(rawLine);
    if (!match) {
      continue;
    }
    const value = match[1].trim();
    if (!value || /\{\{[^}]*\}\}/.test(value)) {
      continue;
    }
    for (const part of value.split(/[、,，;；|]/)) {
      const alias = part.trim();
      if (alias && !seen.has(alias)) {
        seen.add(alias);
        out.push(alias);
      }
    }
  }
  return out;
}

/** Stored aliases + skeleton body aliases, de-duplicated. */
export function targetAliases(aliasesJson: string, contentMd: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const alias of [...parseAliases(aliasesJson), ...parseBodyAliases(contentMd)]) {
    if (alias && !seen.has(alias)) {
      seen.add(alias);
      out.push(alias);
    }
  }
  return out;
}

/**
 * Replace confirmed mention texts in Markdown with placeholders so the renderer
 * can swap them for clickable chips without breaking table pipes etc.
 */
export function maskMentions(
  md: string,
  mentions: MentionSelection[],
): { masked: string; map: MentionToken[] } {
  if (!md || mentions.length === 0) {
    return { masked: md, map: [] };
  }
  const deduped: MentionSelection[] = [];
  const seenText = new Set<string>();
  for (const mention of mentions) {
    if (!mention.text || seenText.has(mention.text)) {
      continue;
    }
    seenText.add(mention.text);
    deduped.push(mention);
  }
  deduped.sort((a, b) => b.text.length - a.text.length);

  const blocked = codeRanges(md);
  const hits: { start: number; end: number; mention: MentionSelection }[] = [];
  for (const mention of deduped) {
    for (const hit of findOccurrences(md, mention.text, blocked)) {
      hits.push({ ...hit, mention });
    }
  }
  if (hits.length === 0) {
    return { masked: md, map: [] };
  }
  hits.sort((a, b) => a.start - b.start);

  let masked = '';
  let last = 0;
  const map: MentionToken[] = [];
  hits.forEach((hit, index) => {
    const token = `\u241E${index}\u241E`;
    masked += md.slice(last, hit.start) + token;
    last = hit.end;
    map.push({
      token,
      id: hit.mention.targetId,
      name: hit.mention.text,
      start: hit.start,
      end: hit.end,
    });
  });
  masked += md.slice(last);
  return { masked, map };
}

/** Confirmed mentions whose text still exists in the body. */
export function activeMentions<T extends MentionRowLike>(
  content: string,
  rows: T[],
): { text: string; targetId: string; row: T; occurrenceCount: number }[] {
  const out: { text: string; targetId: string; row: T; occurrenceCount: number }[] = [];
  if (!content || rows.length === 0) {
    return out;
  }
  // Compute code ranges once for the whole body instead of once per row.
  const blocked = codeRanges(content);
  for (const row of rows) {
    const occurrenceCount = countOccurrencesIn(content, row.mention_text, blocked);
    if (occurrenceCount > 0) {
      out.push({
        text: row.mention_text,
        targetId: row.target_item_id,
        row,
        occurrenceCount,
      });
    }
  }
  return out;
}

/** Distinct target cards among still-active mentions. */
export function activeTargetCount(content: string, rows: MentionRowLike[]): number {
  const ids = new Set<string>();
  for (const item of activeMentions(content, rows)) {
    ids.add(item.targetId);
  }
  return ids.size;
}
