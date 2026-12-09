export type Sel = { start: number; end: number };
export type Result = { text: string; selection: Sel };

export type RefKind = 'card' | 'template';

export type Ref = { kind: RefKind; id: string; name: string; start: number; end: number };

/** A ref without positional data (kind + id + display name). */
export type RefEnd = { kind: RefKind; id: string; name: string };

export type RefToken = {
  kind: RefKind;
  token: string;
  id: string;
  name: string;
  start: number;
  end: number;
};

export type UnsupportedSyntax = { images: boolean; html: boolean };

const REF_SOURCE = String.raw`\[\[(c|t):([A-Za-z0-9_-]{4,32})\|((?:\\[|\[\]]|[^\]\n\\]){0,240})\]\]`;

function refRe(): RegExp {
  return new RegExp(REF_SOURCE, 'g');
}

function kindOf(raw: string): RefKind {
  return raw === 't' ? 'template' : 'card';
}

export function escapeName(name: string): string {
  return name.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\]/g, '\\]');
}

export function unescapeName(name: string): string {
  return name.replace(/\\([\\|\]])/g, '$1');
}

export function makeRef(id: string, name: string): string {
  return `[[c:${id}|${escapeName(name)}]]`;
}

export function makeTemplateRef(id: string, name: string): string {
  return `[[t:${id}|${escapeName(name)}]]`;
}

export function makeAnyRef(kind: RefKind, id: string, name: string): string {
  return kind === 'template' ? makeTemplateRef(id, name) : makeRef(id, name);
}

export function findRefs(md: string): Ref[] {
  const re = refRe();
  const out: Ref[] = [];
  let match: RegExpExecArray | null = re.exec(md);
  while (match !== null) {
    out.push({
      kind: kindOf(match[1]),
      id: match[2],
      name: unescapeName(match[3]),
      start: match.index,
      end: match.index + match[0].length,
    });
    if (match[0].length === 0) {
      re.lastIndex++;
    }
    match = re.exec(md);
  }
  return out;
}

export function insertRef(text: string, sel: Sel, id: string, name: string): Result {
  return insertAnyRef(text, sel, 'card', id, name);
}

/** Insert a ref of either kind, preserving the `[[c:…]]` / `[[t:…]]` token. */
export function insertAnyRef(
  text: string,
  sel: Sel,
  kind: RefKind,
  id: string,
  name: string,
): Result {
  const token = makeAnyRef(kind, id, name);
  const next = text.slice(0, sel.start) + token + text.slice(sel.end);
  const pos = sel.start + token.length;
  return { text: next, selection: { start: pos, end: pos } };
}

/**
 * Distinct refs already present in `md`, de-duplicated by `kind:id` and kept in
 * first-appearance order (first name wins). Drives the editor's quick-insert
 * chips: whatever has been inserted shows up, in the order it was used.
 */
export function uniqueRefs(md: string): RefEnd[] {
  const seen = new Set<string>();
  const out: RefEnd[] = [];
  for (const ref of findRefs(md)) {
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({ kind: ref.kind, id: ref.id, name: ref.name });
  }
  return out;
}

export function removeRef(text: string, start: number, end: number): string {
  return text.slice(0, start) + text.slice(end);
}

export function rewriteName(
  md: string,
  id: string,
  newName: string,
): { md: string; count: number } {
  const re = refRe();
  let out = '';
  let last = 0;
  let count = 0;
  let match: RegExpExecArray | null = re.exec(md);
  while (match !== null) {
    if (match[2] === id) {
      out += md.slice(last, match.index) + makeAnyRef(kindOf(match[1]), id, newName);
      count++;
    } else {
      out += md.slice(last, match.index) + match[0];
    }
    last = match.index + match[0].length;
    if (match[0].length === 0) {
      re.lastIndex++;
    }
    match = re.exec(md);
  }
  if (count === 0) {
    return { md, count: 0 };
  }
  return { md: out + md.slice(last), count };
}

export function demoteRefs(
  md: string,
  id: string,
  fallbackName: string,
): { md: string; count: number } {
  const re = refRe();
  let out = '';
  let last = 0;
  let count = 0;
  let match: RegExpExecArray | null = re.exec(md);
  while (match !== null) {
    if (match[2] === id) {
      out += md.slice(last, match.index) + fallbackName;
      count++;
    } else {
      out += md.slice(last, match.index) + match[0];
    }
    last = match.index + match[0].length;
    if (match[0].length === 0) {
      re.lastIndex++;
    }
    match = re.exec(md);
  }
  if (count === 0) {
    return { md, count: 0 };
  }
  return { md: out + md.slice(last), count };
}

export function maskRefs(md: string): { masked: string; map: RefToken[] } {
  const refs = findRefs(md);
  if (refs.length === 0) {
    return { masked: md, map: [] };
  }
  let out = '';
  let last = 0;
  const map: RefToken[] = [];
  refs.forEach((ref, index) => {
    const token = `\u241E${index}\u241E`;
    map.push({
      kind: ref.kind,
      token,
      id: ref.id,
      name: ref.name,
      start: ref.start,
      end: ref.end,
    });
    out += md.slice(last, ref.start) + token;
    last = ref.end;
  });
  out += md.slice(last);
  return { masked: out, map };
}

export function hasUnsupportedSyntax(md: string): UnsupportedSyntax | null {
  const images = /!\[[^\]]*\]\([^)]*\)/.test(md) || /<img\b/i.test(md);
  const html = /<\/?[a-zA-Z][^>]*>/.test(md);
  if (!images && !html) {
    return null;
  }
  return { images, html };
}
