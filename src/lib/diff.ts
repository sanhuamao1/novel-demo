import { diffChars, diffLines } from 'diff';
import { fnv1a } from './hash';

/** Character range `[start, end)` within a single line. */
export type Range = [number, number];

/**
 * A replacement region. `oldLines = []` means pure addition and
 * `newLines = []` means pure deletion. `inline` is grouped by line index:
 * `inline.old[i]` holds the deleted ranges of `oldLines[i]`, and
 * `inline.new[i]` holds the inserted ranges of `newLines[i]`.
 */
export type ChangeBlock = {
  id: string;
  oldLines: string[];
  newLines: string[];
  inline: { old: Range[][]; new: Range[][] };
};

export type Segment =
  | { kind: 'equal'; lines: string[] }
  | { kind: 'collapsed'; count: number; lines: string[] }
  | { kind: 'change'; block: ChangeBlock };

/** Split a diff chunk into lines, keeping blank lines and dropping the
 * trailing empty token produced by a final `\n`. */
function splitLines(value: string): string[] {
  const lines = value.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function pushEqual(segments: Segment[], lines: string[]): void {
  if (lines.length === 0) {
    return;
  }
  if (lines.length <= 3) {
    segments.push({ kind: 'equal', lines });
    return;
  }
  segments.push({ kind: 'equal', lines: [lines[0]] });
  segments.push({
    kind: 'collapsed',
    count: lines.length - 2,
    lines: lines.slice(1, -1),
  });
  segments.push({ kind: 'equal', lines: [lines[lines.length - 1]] });
}

/** Pair up old/new lines by index (diffChars) and derive inline ranges. */
function buildBlock(index: number, oldLines: string[], newLines: string[]): ChangeBlock {
  const oldRanges: Range[][] = [];
  const newRanges: Range[][] = [];
  const pairs = Math.min(oldLines.length, newLines.length);

  for (let i = 0; i < pairs; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];
    const deleted: Range[] = [];
    const inserted: Range[] = [];
    let oldPos = 0;
    let newPos = 0;

    for (const part of diffChars(oldLine, newLine)) {
      const length = part.value.length;
      if (part.added) {
        if (length > 0) {
          inserted.push([newPos, newPos + length]);
        }
        newPos += length;
      } else if (part.removed) {
        if (length > 0) {
          deleted.push([oldPos, oldPos + length]);
        }
        oldPos += length;
      } else {
        oldPos += length;
        newPos += length;
      }
    }

    oldRanges[i] = deleted;
    newRanges[i] = inserted;
  }

  // Unpaired lines are a full-line change.
  for (let i = pairs; i < oldLines.length; i++) {
    oldRanges[i] = oldLines[i].length > 0 ? [[0, oldLines[i].length]] : [];
  }
  for (let i = pairs; i < newLines.length; i++) {
    newRanges[i] = newLines[i].length > 0 ? [[0, newLines[i].length]] : [];
  }

  const id =
    `${index}-` + fnv1a(oldLines.join('\n') + '\u0000' + newLines.join('\n')).slice(0, 8);

  return {
    id,
    oldLines,
    newLines,
    inline: { old: oldRanges, new: newRanges },
  };
}

/**
 * Build a single-column segment list from two chapter bodies. Identical text
 * yields an empty array (UI shows the "no differences" empty state).
 */
export function buildDiff(oldText: string, newText: string): Segment[] {
  if (oldText === newText) {
    return [];
  }

  const segments: Segment[] = [];
  let oldLines: string[] = [];
  let newLines: string[] = [];
  let index = 0;

  const flush = () => {
    if (oldLines.length === 0 && newLines.length === 0) {
      return;
    }
    segments.push({ kind: 'change', block: buildBlock(index++, oldLines, newLines) });
    oldLines = [];
    newLines = [];
  };

  for (const part of diffLines(oldText, newText)) {
    const lines = splitLines(part.value);
    if (part.added) {
      newLines.push(...lines);
    } else if (part.removed) {
      oldLines.push(...lines);
    } else {
      flush();
      pushEqual(segments, lines);
    }
  }
  flush();

  return segments;
}

/**
 * Rebuild text from a segment list. Applied blocks take `newLines`, the rest
 * keep `oldLines`; collapsed equal content is always preserved. Used by tests
 * and reserved for future per-block adoption.
 */
export function applyDiff(segments: Segment[], appliedIds: Set<string> | 'all'): string {
  const out: string[] = [];
  for (const segment of segments) {
    if (segment.kind === 'change') {
      const apply =
        appliedIds === 'all' || appliedIds.has(segment.block.id);
      out.push(...(apply ? segment.block.newLines : segment.block.oldLines));
    } else {
      out.push(...segment.lines);
    }
  }
  return out.join('\n');
}
