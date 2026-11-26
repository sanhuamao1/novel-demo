export type RelDir = 'forward' | 'both';

export type Relation = { from: string; to: string; dir: RelDir; desc: string };

export type ParsedLine =
  | { kind: 'relation'; line: number; raw: string; relation: Relation }
  | { kind: 'raw'; line: number; raw: string; reason?: string };

export type RelationError = { line: number; raw: string; reason: string };

export type ParseResult = {
  lines: ParsedLine[];
  relations: Relation[];
  errors: RelationError[];
};

export type RelationView = { dir: 'out' | 'in' | 'both'; other: string; desc: string };

export type RewriteResult = { text: string; count: number };

const LINE_RE = /^\s*([^->|\n]+?)\s*(->|-)\s*([^>|\n]+?)\s*(?:\|\s*(.*?))?\s*$/;

function formatRelation(relation: Relation): string {
  const sep = relation.dir === 'forward' ? ' -> ' : ' - ';
  const base = `${relation.from}${sep}${relation.to}`;
  return relation.desc ? `${base} | ${relation.desc}` : base;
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
    const from = match[1].trim();
    const to = match[3].trim();
    if (!from || !to) {
      const reason = '关系参与方不能为空';
      lines.push({ kind: 'raw', line: index, raw, reason });
      errors.push({ line: index, raw, reason });
      return;
    }
    const relation: Relation = {
      from,
      to,
      dir: match[2] === '->' ? 'forward' : 'both',
      desc: (match[4] ?? '').trim(),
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

export function rewriteRelationName(
  text: string,
  oldName: string,
  newName: string,
): RewriteResult {
  if (!text || !oldName) {
    return { text, count: 0 };
  }
  const parsed = parseRelations(text);
  let count = 0;
  const out = parsed.lines.map(line => {
    if (line.kind !== 'relation') {
      return line.raw;
    }
    const rel = line.relation;
    const hitFrom = rel.from === oldName;
    const hitTo = rel.to === oldName;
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
      from: hitFrom ? newName : rel.from,
      to: hitTo ? newName : rel.to,
      dir: rel.dir,
      desc: rel.desc,
    });
  });
  return { text: out.join('\n'), count };
}

export function relationsOfItem(
  input: string | Relation[],
  title: string,
): RelationView[] {
  const relations = typeof input === 'string' ? parseRelations(input).relations : input;
  const out: RelationView[] = [];
  for (const rel of relations) {
    if (rel.from === title && rel.to === title) {
      out.push({ dir: 'both', other: title, desc: rel.desc });
      continue;
    }
    if (rel.from === title) {
      out.push({
        dir: rel.dir === 'forward' ? 'out' : 'both',
        other: rel.to,
        desc: rel.desc,
      });
      continue;
    }
    if (rel.to === title) {
      out.push({
        dir: rel.dir === 'forward' ? 'in' : 'both',
        other: rel.from,
        desc: rel.desc,
      });
    }
  }
  return out;
}
