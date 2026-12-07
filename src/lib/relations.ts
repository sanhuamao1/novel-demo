export type RelDir = 'forward' | 'both' | 'own';

/**
 * A relation endpoint: `title` is a display cache, `id` the stable card identity.
 * New relations always carry ids; title-only endpoints are tolerated defensively.
 */
export type RelationEnd = { id: string; title: string };

export type Relation = {
  from: string;
  to: string;
  fromId: string;
  toId: string;
  dir: RelDir;
  desc: string;
};

/** Which relation types a category exposes in the graph editor. */
export type RelationConfig = {
  forward: boolean;
  both: boolean;
  own: boolean;
  desc: boolean;
};

export type ParsedLine =
  | { kind: 'relation'; line: number; raw: string; relation: Relation }
  | { kind: 'raw'; line: number; raw: string; reason?: string };

export type RelationError = { line: number; raw: string; reason: string };

export type ParseResult = {
  lines: ParsedLine[];
  relations: Relation[];
  errors: RelationError[];
};

export type RelationView = {
  dir: 'out' | 'in' | 'both' | 'parent' | 'child';
  other: string;
  otherId: string;
  desc: string;
};

export type RewriteResult = { text: string; count: number };

/** A visually merged group: a single right-hand node with several left members. */
export type RelationGroup = {
  to: string;
  toId: string;
  dir: RelDir;
  desc: string;
  froms: RelationEnd[];
};

/**
 * Canonical ordering of the three relation types used when sorting & merging:
 * 归属 → 单向 → 双向.
 */
export const REL_DIR_ORDER: Record<RelDir, number> = {
  own: 0,
  forward: 1,
  both: 2,
};

const LINE_RE = /^\s*([^->=|\n]+?)\s*(->|>|-)\s*([^>|\n]+?)\s*(?:\|\s*(.*?))?\s*$/;
const END_ID_RE = /^(.*)#([0-9a-z]{12})$/;

function splitEnd(raw: string): RelationEnd {
  const text = raw.trim();
  const match = END_ID_RE.exec(text);
  if (match) {
    return { id: match[2], title: match[1].trim() };
  }
  return { id: '', title: text };
}

function formatEnd(title: string, id: string): string {
  return id ? `${title}#${id}` : title;
}

function sepFor(dir: RelDir): string {
  return dir === 'forward' ? ' -> ' : dir === 'own' ? ' > ' : ' - ';
}

function formatRelation(relation: Relation): string {
  const base = `${formatEnd(relation.from, relation.fromId)}${sepFor(relation.dir)}${formatEnd(
    relation.to,
    relation.toId,
  )}`;
  if (relation.dir === 'own' || !relation.desc) {
    return base;
  }
  return `${base} | ${relation.desc}`;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sameEnd(a: RelationEnd, b: RelationEnd): boolean {
  return a.id === b.id;
}

function keyOf(end: RelationEnd): string {
  return end.id;
}

export function parseRelations(text: string): ParseResult {
  const lines: ParsedLine[] = [];
  const relations: Relation[] = [];
  const errors: RelationError[] = [];

  if (text === '') {
    return { lines, relations, errors };
  }

  const rawLines = text.split('\n');
  rawLines.forEach((raw, index) => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      lines.push({ kind: 'raw', line: index, raw });
      return;
    }
    const match = LINE_RE.exec(raw);
    if (!match) {
      const reason = '无法解析的关系行';
      lines.push({ kind: 'raw', line: index, raw, reason });
      errors.push({ line: index, raw, reason });
      return;
    }
    const from = splitEnd(match[1]);
    const to = splitEnd(match[3]);
    if (!from.title || !to.title) {
      const reason = '关系参与方不能为空';
      lines.push({ kind: 'raw', line: index, raw, reason });
      errors.push({ line: index, raw, reason });
      return;
    }
    const dir: RelDir = match[2] === '->' ? 'forward' : match[2] === '>' ? 'own' : 'both';
    const relation: Relation = {
      from: from.title,
      to: to.title,
      fromId: from.id,
      toId: to.id,
      dir,
      desc: dir === 'own' ? '' : (match[4] ?? '').trim(),
    };
    lines.push({ kind: 'relation', line: index, raw, relation });
    relations.push(relation);
  });

  return { lines, relations, errors };
}

export function serializeRelations(lines: ParsedLine[]): string {
  const out: string[] = [];
  for (const line of lines) {
    if (line.kind === 'raw') {
      out.push(line.raw);
      continue;
    }
    if (!line.relation.from || !line.relation.to) {
      continue;
    }
    out.push(formatRelation(line.relation));
  }
  return out.join('\n');
}

export function relationsToText(relations: Relation[]): string {
  return relations.map(formatRelation).join('\n');
}

/**
 * Groups relations by (right node, type, description), keeping the canonical
 * 归属 → 单向 → 双向 order and sorting by the right node name. Empty members
 * (in-progress rows) are dropped here; the editor keeps them in its own state.
 */
export function groupRelations(relations: Relation[]): RelationGroup[] {
  const sorted = relations.map(relation => ({
    ...relation,
    desc: relation.dir === 'own' ? '' : relation.desc,
  }));
  sorted.sort((a, b) => {
    const byTo = cmp(a.to, b.to);
    if (byTo !== 0) {
      return byTo;
    }
    const byType = REL_DIR_ORDER[a.dir] - REL_DIR_ORDER[b.dir];
    if (byType !== 0) {
      return byType;
    }
    return cmp(a.desc, b.desc);
  });

  const map = new Map<string, RelationGroup>();
  const order: string[] = [];
  for (const relation of sorted) {
    const key = `${relation.toId}\u0000${relation.dir}\u0000${relation.desc}`;
    let group = map.get(key);
    if (!group) {
      group = {
        to: relation.to,
        toId: relation.toId,
        dir: relation.dir,
        desc: relation.desc,
        froms: [],
      };
      map.set(key, group);
      order.push(key);
    }
    const fromKey = keyOf({ id: relation.fromId, title: relation.from });
    if (relation.from && !group.froms.some(item => keyOf(item) === fromKey)) {
      group.froms.push({ id: relation.fromId, title: relation.from });
    }
  }
  const groups = order.map(key => map.get(key) as RelationGroup);
  for (const group of groups) {
    group.froms.sort((a, b) => cmp(a.title, b.title));
  }
  return groups;
}

export function groupsToRelations(groups: RelationGroup[]): Relation[] {
  const out: Relation[] = [];
  for (const group of groups) {
    for (const from of group.froms) {
      if (!from.title || !group.to) {
        continue;
      }
      out.push({
        from: from.title,
        to: group.to,
        fromId: from.id,
        toId: group.toId,
        dir: group.dir,
        desc: group.dir === 'own' ? '' : group.desc,
      });
    }
  }
  return out;
}

/** Canonical text: sorted+merged relation lines followed by raw/comment lines. */
export function buildRelationText(groups: RelationGroup[], raws: string[]): string {
  const relationText = relationsToText(groupsToRelations(groups));
  const rawText = raws.join('\n');
  if (relationText && rawText) {
    return `${relationText}\n${rawText}`;
  }
  return relationText || rawText;
}

function rawLinesOf(parsed: ParseResult): string[] {
  return parsed.lines
    .filter(line => line.kind === 'raw' && line.raw.trim() !== '')
    .map(line => line.raw);
}

export function normalizeRelationText(text: string): string {
  const parsed = parseRelations(text);
  const groups = groupRelations(parsed.relations);
  return buildRelationText(groups, rawLinesOf(parsed));
}

function rebuild(relations: Relation[], raws: string[]): string {
  return buildRelationText(groupRelations(relations), raws);
}

/** True when adding `from > to` would make `to` part of `from`'s subtree. */
export function wouldCreateOwnCycle(
  relations: Relation[],
  from: RelationEnd,
  to: RelationEnd,
): boolean {
  if (sameEnd(from, to)) {
    return true;
  }
  const parentOf = new Map<string, RelationEnd>();
  for (const relation of relations) {
    if (relation.dir !== 'own') {
      continue;
    }
    const childKey = keyOf({ id: relation.fromId, title: relation.from });
    if (!parentOf.has(childKey)) {
      parentOf.set(childKey, { id: relation.toId, title: relation.to });
    }
  }
  const targetKey = keyOf(to);
  let cursor = parentOf.get(targetKey);
  let guard = 0;
  while (cursor && guard < 10000) {
    if (sameEnd(cursor, from)) {
      return true;
    }
    cursor = parentOf.get(keyOf(cursor));
    guard++;
  }
  return false;
}

export type AddRelationResult = { text: string; ok: boolean; reason?: string };

/**
 * Adds `from <dir> to`, replacing any existing relation between the same
 * ordered pair (so dragging a new type over an old one overwrites it). Raw /
 * comment lines are preserved. Ownership cycles are rejected.
 */
export function addRelationText(
  text: string,
  from: RelationEnd,
  to: RelationEnd,
  dir: RelDir,
): AddRelationResult {
  if (!from.title || !to.title) {
    return { text, ok: false, reason: '关系参与方不能为空' };
  }
  if (sameEnd(from, to)) {
    return { text, ok: false, reason: '不能和自己建立关系' };
  }
  const parsed = parseRelations(text);
  if (dir === 'own' && wouldCreateOwnCycle(parsed.relations, from, to)) {
    return { text, ok: false, reason: '归属关系不能形成环' };
  }
  const relations = parsed.relations.filter(
    relation =>
      !(
        sameEnd({ id: relation.fromId, title: relation.from }, from) &&
        sameEnd({ id: relation.toId, title: relation.to }, to)
      ),
  );
  relations.push({
    from: from.title,
    to: to.title,
    fromId: from.id,
    toId: to.id,
    dir,
    desc: '',
  });
  return { text: rebuild(relations, rawLinesOf(parsed)), ok: true };
}

export function removeRelationText(
  text: string,
  from: RelationEnd,
  to: RelationEnd,
  dir: RelDir,
): string {
  const parsed = parseRelations(text);
  const relations = parsed.relations.filter(
    relation =>
      !(
        relation.dir === dir &&
        sameEnd({ id: relation.fromId, title: relation.from }, from) &&
        sameEnd({ id: relation.toId, title: relation.to }, to)
      ),
  );
  return rebuild(relations, rawLinesOf(parsed));
}

export function setRelationDescText(
  text: string,
  from: RelationEnd,
  to: RelationEnd,
  dir: RelDir,
  desc: string,
): string {
  const parsed = parseRelations(text);
  const relations = parsed.relations.map(relation =>
    relation.dir === dir &&
    sameEnd({ id: relation.fromId, title: relation.from }, from) &&
    sameEnd({ id: relation.toId, title: relation.to }, to)
      ? { ...relation, desc: dir === 'own' ? '' : desc }
      : relation,
  );
  return rebuild(relations, rawLinesOf(parsed));
}

/** Refresh display titles for every endpoint carrying `id` (rename cascade). */
export function rewriteRelationById(
  text: string,
  id: string,
  newTitle: string,
): RewriteResult {
  if (!text || !id) {
    return { text, count: 0 };
  }
  const parsed = parseRelations(text);
  let count = 0;
  const out = parsed.lines.map(line => {
    if (line.kind !== 'relation') {
      return line.raw;
    }
    const rel = line.relation;
    const hitFrom = rel.fromId === id;
    const hitTo = rel.toId === id;
    if (!hitFrom && !hitTo) {
      return line.raw;
    }
    if (hitFrom) {
      count++;
    }
    if (hitTo) {
      count++;
    }
    return formatRelation({
      ...rel,
      from: hitFrom ? newTitle : rel.from,
      to: hitTo ? newTitle : rel.to,
    });
  });
  return { text: out.join('\n'), count };
}

export function relationsOfItem(
  input: string | Relation[],
  itemId: string,
): RelationView[] {
  const relations = typeof input === 'string' ? parseRelations(input).relations : input;
  const out: RelationView[] = [];
  for (const rel of relations) {
    const isFrom = rel.fromId === itemId;
    const isTo = rel.toId === itemId;
    if (isFrom && isTo) {
      out.push({ dir: 'both', other: rel.to, otherId: rel.toId, desc: rel.desc });
      continue;
    }
    if (isFrom) {
      out.push({
        dir: rel.dir === 'forward' ? 'out' : rel.dir === 'both' ? 'both' : 'child',
        other: rel.to,
        otherId: rel.toId,
        desc: rel.desc,
      });
      continue;
    }
    if (isTo) {
      out.push({
        dir: rel.dir === 'forward' ? 'in' : rel.dir === 'both' ? 'both' : 'parent',
        other: rel.from,
        otherId: rel.fromId,
        desc: rel.desc,
      });
    }
  }
  return out;
}
