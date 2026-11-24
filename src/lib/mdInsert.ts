import type { Result, Sel } from './refs';

export type { Result, Sel } from './refs';
export { insertRef } from './refs';

type Line = { start: number; end: number; line: string };

type LineEdit = { removed: number; added: number; newLine: string };

const UL_RE = /^([-*+])\s+/;
const OL_RE = /^(\d+)\.\s+/;
const HEADING_RE = /^(#{1,6})\s+/;

export function lineStartOf(text: string, index: number): number {
  if (index <= 0) {
    return 0;
  }
  const clamped = Math.min(index, text.length);
  const nl = text.lastIndexOf('\n', clamped - 1);
  return nl + 1;
}

function lineEndOf(text: string, start: number): number {
  const nl = text.indexOf('\n', start);
  return nl === -1 ? text.length : nl;
}

export function lineRangeOf(text: string, sel: Sel): { first: number; last: number } {
  const first = lineStartOf(text, sel.start);
  const endIndex = sel.end > sel.start ? sel.end - 1 : sel.start;
  const last = lineStartOf(text, endIndex);
  return { first, last };
}

function collectLines(text: string, firstStart: number, lastStart: number): Line[] {
  const out: Line[] = [];
  let p = firstStart;
  while (true) {
    const end = lineEndOf(text, p);
    out.push({ start: p, end, line: text.slice(p, end) });
    if (p >= lastStart) {
      break;
    }
    p = end + 1;
  }
  return out;
}

/**
 * When the caret sits at the end of a non-empty line that does not already
 * carry the target marker, the marker is added on a fresh line below instead of
 * prefixing (and reformatting) the existing content. Matches "有内容则换行插入".
 * Returns null when the normal toggle path should run instead.
 */
function newLineInsertion(
  text: string,
  sel: Sel,
  marker: string,
  hasMarker: (line: string) => boolean,
): Result | null {
  if (sel.start !== sel.end) {
    return null;
  }
  const first = lineStartOf(text, sel.start);
  const end = lineEndOf(text, first);
  const line = text.slice(first, end);
  if (line.trim() === '' || hasMarker(line)) {
    return null;
  }
  const trimmedEnd = first + line.replace(/\s+$/, '').length;
  if (sel.start < trimmedEnd) {
    return null;
  }
  const next = text.slice(0, end) + '\n' + marker + text.slice(end);
  const pos = end + 1 + marker.length;
  return { text: next, selection: { start: pos, end: pos } };
}

function applyLineEdits(
  text: string,
  sel: Sel,
  firstStart: number,
  blockEnd: number,
  edits: LineEdit[],
): Result {
  const block = text.slice(firstStart, blockEnd);
  const originalLines = block.split('\n');
  const starts: number[] = [];
  let p = 0;
  originalLines.forEach(line => {
    starts.push(p);
    p += line.length + 1;
  });

  const deltas = edits.map(edit => edit.added - edit.removed);
  const before: number[] = [];
  let acc = 0;
  deltas.forEach(delta => {
    before.push(acc);
    acc += delta;
  });
  const totalDelta = acc;

  const newBlock = edits.map(edit => edit.newLine).join('\n');
  const next = text.slice(0, firstStart) + newBlock + text.slice(blockEnd);

  const mapOffset = (offset: number): number => {
    if (offset < firstStart) {
      return offset;
    }
    if (offset >= blockEnd) {
      return Math.min(offset + totalDelta, next.length);
    }
    const local = offset - firstStart;
    let idx = 0;
    for (let i = 0; i < starts.length; i++) {
      if (starts[i] <= local) {
        idx = i;
      }
    }
    const lineRel = local - starts[idx];
    const edit = edits[idx];
    const newLineStart = starts[idx] + before[idx];
    const newLocal =
      lineRel >= edit.removed ? lineRel - edit.removed + edit.added : edit.added;
    return firstStart + newLineStart + newLocal;
  };

  return {
    text: next,
    selection: { start: mapOffset(sel.start), end: mapOffset(sel.end) },
  };
}

export function toggleHeading(text: string, sel: Sel, level: 2 | 3): Result {
  const prefix = `${'#'.repeat(level)} `;
  const newline = newLineInsertion(text, sel, prefix, line => HEADING_RE.test(line));
  if (newline) {
    return newline;
  }
  const { first, last } = lineRangeOf(text, sel);
  const lines = collectLines(text, first, last);
  const blockEnd = lines[lines.length - 1].end;
  const edits: LineEdit[] = lines.map(({ line }) => {
    const match = HEADING_RE.exec(line);
    const removed = match ? match[0].length : 0;
    const current = match ? match[1].length : 0;
    const nextPrefix = current === level ? '' : `${'#'.repeat(level)} `;
    return { removed, added: nextPrefix.length, newLine: nextPrefix + line.slice(removed) };
  });
  return applyLineEdits(text, sel, first, blockEnd, edits);
}

export function toggleUnordered(text: string, sel: Sel): Result {
  const newline = newLineInsertion(text, sel, '- ', line => UL_RE.test(line) || OL_RE.test(line));
  if (newline) {
    return newline;
  }
  const { first, last } = lineRangeOf(text, sel);
  const lines = collectLines(text, first, last);
  const blockEnd = lines[lines.length - 1].end;
  const hasOrdered = lines.some(({ line }) => OL_RE.test(line));
  const edits: LineEdit[] = lines.map(({ line }) => {
    const ul = UL_RE.exec(line);
    if (!hasOrdered && ul) {
      return { removed: ul[0].length, added: 0, newLine: line.slice(ul[0].length) };
    }
    const ol = OL_RE.exec(line);
    const removed = ul ? ul[0].length : ol ? ol[0].length : 0;
    return { removed, added: 2, newLine: `- ${line.slice(removed)}` };
  });
  return applyLineEdits(text, sel, first, blockEnd, edits);
}

export function toggleOrdered(text: string, sel: Sel): Result {
  const newline = newLineInsertion(text, sel, '1. ', line => UL_RE.test(line) || OL_RE.test(line));
  if (newline) {
    return newline;
  }
  const { first, last } = lineRangeOf(text, sel);
  const lines = collectLines(text, first, last);
  const blockEnd = lines[lines.length - 1].end;
  const allOrdered = lines.every(({ line }) => OL_RE.test(line));
  let n = 1;
  const edits: LineEdit[] = lines.map(({ line }) => {
    const ol = OL_RE.exec(line);
    if (allOrdered && ol) {
      return { removed: ol[0].length, added: 0, newLine: line.slice(ol[0].length) };
    }
    const ul = UL_RE.exec(line);
    const removed = ul ? ul[0].length : ol ? ol[0].length : 0;
    const prefix = `${n}. `;
    n += 1;
    return { removed, added: prefix.length, newLine: prefix + line.slice(removed) };
  });
  return applyLineEdits(text, sel, first, blockEnd, edits);
}

export function insertSnippet(text: string, sel: Sel, snippet: string): Result {
  const next = text.slice(0, sel.start) + snippet + text.slice(sel.end);
  const pos = sel.start + snippet.length;
  return { text: next, selection: { start: pos, end: pos } };
}

/**
 * When the user presses Enter inside a list item, continue the list on the new
 * line: unordered lines get another `- `, ordered lines get the next number.
 *
 * Only fires for a single `\n` insertion (paste / multi-char edits are left
 * untouched). Pressing Enter on an empty marker (e.g. `- ` with nothing after)
 * drops the marker so the list can be exited. Returns null when nothing should
 * be applied.
 */
export function applyListContinuation(prev: string, next: string): Result | null {
  if (next.length !== prev.length + 1) {
    return null;
  }
  const max = Math.min(prev.length, next.length);
  let insertAt = 0;
  while (insertAt < max && prev[insertAt] === next[insertAt]) {
    insertAt++;
  }
  if (next[insertAt] !== '\n') {
    return null;
  }
  if (next.slice(insertAt + 1) !== prev.slice(insertAt)) {
    return null;
  }

  const lineStart = insertAt === 0 ? 0 : prev.lastIndexOf('\n', insertAt - 1) + 1;
  const line = prev.slice(lineStart, insertAt);

  const ol = OL_RE.exec(line);
  if (ol) {
    const body = line.slice(ol[0].length);
    if (body.trim() === '') {
      const text = next.slice(0, lineStart) + next.slice(insertAt);
      return { text, selection: { start: lineStart, end: lineStart } };
    }
    const marker = `${Number(ol[1]) + 1}. `;
    const pos = insertAt + 1 + marker.length;
    return {
      text: next.slice(0, insertAt + 1) + marker + next.slice(insertAt + 1),
      selection: { start: pos, end: pos },
    };
  }

  const ul = UL_RE.exec(line);
  if (ul) {
    const body = line.slice(ul[0].length);
    if (body.trim() === '') {
      const text = next.slice(0, lineStart) + next.slice(insertAt);
      return { text, selection: { start: lineStart, end: lineStart } };
    }
    const pos = insertAt + 1 + 2;
    return {
      text: next.slice(0, insertAt + 1) + '- ' + next.slice(insertAt + 1),
      selection: { start: pos, end: pos },
    };
  }

  return null;
}
