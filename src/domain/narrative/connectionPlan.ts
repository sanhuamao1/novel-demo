export type ConnectionRef = { kind: 'card'; id: string } | { kind: 'draft'; key: string };
export type ConnectionSuggestion = {
  key: string;
  line: ConnectionRef;
  event: ConnectionRef;
  changeType: string;
  changeDescription: string;
  stateBefore: string;
  stateAfter: string;
  impact: string;
};
export type ConnectionPlan = { suggestions: ConnectionSuggestion[] };

function record(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
}
function field(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}
function ref(v: unknown): ConnectionRef | null {
  const r = record(v);
  if (r.kind === 'card' && field(r.id) && !r.key) return { kind: 'card', id: field(r.id) };
  if (r.kind === 'draft' && field(r.key) && !r.id) return { kind: 'draft', key: field(r.key) };
  return null;
}

/** Reject the entire malformed plan so references cannot silently change meaning. */
export function parseConnectionPlan(value: unknown): ConnectionPlan | null {
  const rows = record(value).suggestions;
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) return null;
  const keys = new Set<string>();
  const pairs = new Set<string>();
  const suggestions: ConnectionSuggestion[] = [];
  for (const row of rows) {
    const r = record(row);
    const key = field(r.key);
    const line = ref(r.line);
    const event = ref(r.event);
    if (!key || !line || !event || keys.has(key)) return null;
    const pair = JSON.stringify([line, event]);
    if (pairs.has(pair)) return null;
    keys.add(key);
    pairs.add(pair);
    suggestions.push({ key, line, event, changeType: field(r.changeType),
      changeDescription: field(r.changeDescription), stateBefore: field(r.stateBefore),
      stateAfter: field(r.stateAfter), impact: field(r.impact) });
  }
  return { suggestions };
}

export function validDraftReferences(plan: ConnectionPlan, cards: { draftKey?: string; id?: string }[]): boolean {
  const keys = cards.filter(c => c.draftKey).map(c => c.draftKey!);
  if (new Set(keys).size !== keys.length) return false;
  if (cards.some(c => !c.draftKey || c.id ||
    !plan.suggestions.some(s => [s.line, s.event].some(r => r.kind === 'draft' && r.key === c.draftKey)))) return false;
  return plan.suggestions.every(s => [s.line, s.event].every(r =>
    r.kind === 'card' || cards.filter(c => c.draftKey === r.key && !c.id).length === 1));
}
