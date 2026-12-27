import { diffLines } from 'diff';

export type CardDraft = { text: string; baseline: string; body: string; start: number };

export function withTemplate(body: string, template: string): CardDraft {
  const blank = { text: template, baseline: template, body: '', start: 0 };
  if (!body) return blank;

  // Restore fields in place only when the saved Markdown round-trips exactly.
  const existing = body.split('\n');
  const lines = template.split('\n');
  const fields = new Map<string, string>();
  for (const line of lines) {
    if (!/[:：]$/.test(line)) continue;
    const filled = existing.find(value => value.startsWith(line));
    if (filled) fields.set(line, filled);
  }
  const filled = lines.map(line => fields.get(line) ?? line).join('\n');
  if (writtenContent(filled, blank) === body) return { ...blank, text: filled, body };

  // Free-form cards keep their original text and get the missing prompts below.
  const prefix = body + '\n\n';
  const text = prefix + lines.filter(line => !fields.has(line)).join('\n');
  return { text, baseline: text, body, start: prefix.split('\n').length - 1 };
}

/** Keep edited lines and the headings that contain them. Never parse saved cards as templates. */
export function writtenContent(text: string, draft: CardDraft | null): string {
  if (!draft) return text;
  if (text === draft.text) return draft.body;

  const result: string[] = [];
  let original = 0;
  let pendingHeading = '';
  // Terminate both last lines so adding a newline doesn't turn a prompt into an edit.
  for (const part of diffLines(draft.baseline + '\n', text + '\n')) {
    for (const line of part.value.slice(0, -1).split('\n')) {
      const placeholder = !part.added && original >= draft.start;
      if (!part.added) original++;
      if (part.removed) continue;
      if (placeholder) {
        if (/^#{1,6} /.test(line)) pendingHeading = line;
        continue;
      }
      if (pendingHeading && line.trim()) {
        if (result.length && result.at(-1)) result.push('');
        result.push(pendingHeading, '');
        pendingHeading = '';
      }
      result.push(line);
    }
  }
  const body = result.join('\n');
  return body === draft.body + '\n' ? draft.body : body.trimEnd();
}
