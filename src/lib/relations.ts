export type RewriteResult = { text: string; count: number };

const LINE_RE = /^(\s*)(.*?)(\s+(?:->|-)\s+)(.*?)(\s*)$/;

export function rewriteRelationName(text: string, oldName: string, newName: string): RewriteResult {
  if (!text) {
    return { text, count: 0 };
  }
  let count = 0;
  const lines = text.split('\n').map(line => {
    if (/^\s*#/.test(line)) {
      return line;
    }
    const pipe = line.indexOf('|');
    const main = pipe === -1 ? line : line.slice(0, pipe);
    const desc = pipe === -1 ? '' : line.slice(pipe);
    const match = LINE_RE.exec(main);
    if (!match) {
      return line;
    }
    const [, lead, from, sep, to, trail] = match;
    if (!from || !to) {
      return line;
    }
    let nextFrom = from;
    let nextTo = to;
    if (from === oldName) {
      nextFrom = newName;
      count++;
    }
    if (to === oldName) {
      nextTo = newName;
      count++;
    }
    if (nextFrom === from && nextTo === to) {
      return line;
    }
    return `${lead}${nextFrom}${sep}${nextTo}${trail}${desc}`;
  });
  return { text: lines.join('\n'), count };
}
