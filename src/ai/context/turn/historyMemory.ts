import type { ChatMessage } from '../../core/transport/sse';
import { estimateTokens } from '../budget/tokenEstimate';
import { estimateMessages } from '../budget/contextBudget';
import { fnv1a } from '../../../lib/hash';
import { parseTaskState, type TaskState } from '../../agent/task/taskState';

export type HistoryEntry = { id: string; message: ChatMessage; original: string; taskState?: TaskState | null };
export type HistorySummary = { version: 1; throughId: string; fingerprint: string; text: string };

function fingerprint(entries: HistoryEntry[]): string {
  return fnv1a(JSON.stringify(entries.map(e => [e.id, e.message.role, e.original, e.taskState])));
}

export function taskStateFromMetadata(raw: string): TaskState | null {
  try { return parseTaskState(JSON.parse(raw).taskState); } catch { return null; }
}

/** Compact older turns into attributed excerpts. Original messages remain untouched. */
export function compactHistory(
  entries: HistoryEntry[], budget: number, cached?: HistorySummary | null,
): { messages: ChatMessage[]; summary: HistorySummary | null } {
  const all = entries.map(e => e.message);
  if (estimateMessages(all) <= budget) return { messages: all, summary: null };
  let start = entries.length;
  let used = 0;
  // Keep the latest user request intact. Older context gets a separate allowance.
  const recentBudget = Math.floor(budget * 0.7);
  while (start > 0) {
    const cost = estimateMessages([entries[start - 1].message]);
    if (start < entries.length && used + cost > recentBudget) break;
    used += cost;
    start--;
  }
  // Avoid starting the retained dialogue with an assistant answer.
  while (start < entries.length - 1 && entries[start].message.role === 'assistant') start++;
  const older = entries.slice(0, start);
  const recent = entries.slice(start).map(e => e.message);
  if (!older.length) return { messages: recent, summary: null };
  const hash = fingerprint(older);
  const prefixText = '以下是较早对话的摘录，仅供参考。AI 输出可能包含建议，当前用户指令优先。\n';
  const available = Math.max(0, budget - estimateMessages(recent) - estimateTokens(prefixText) - 8);
  const limit = Math.min(available, Math.floor(budget * 0.3), 6000);
  let summary: HistorySummary;
  if (cached?.version === 1 && cached.throughId === older[older.length - 1].id &&
      cached.fingerprint === hash && estimateTokens(cached.text) <= limit) {
    summary = cached;
  } else {
    const lines: { index: number; line: string }[] = [];
    const latestState = [...older].reverse().find(e => e.taskState);
    if (latestState?.taskState) {
      const state = latestState.taskState;
      const facts = state.decisions.filter(d => d.source === 'user')
        .map(d => `已确认：${d.key} = ${d.value} [${latestState.id}]`);
      const questions = state.questions.filter(q => q.status === 'open')
        .map(q => `待解决：${q.question} [${latestState.id}]`);
      for (const line of [...facts, ...questions]) {
        if (estimateTokens([...lines.map(x => x.line), line].join('\n')) <= Math.floor(limit / 2)) {
          lines.push({ index: -1, line });
        }
      }
    }
    // Prefer recent author statements when the excerpt budget is tight.
    const order = older.map((_, i) => i).reverse().sort((a, b) =>
      Number(older[b].message.role === 'user') - Number(older[a].message.role === 'user'));
    for (const i of order) {
      const e = older[i];
      const text = e.original.trim().slice(0, 1200);
      if (!text) continue;
      const line = `[${e.message.role === 'user' ? '用户原话' : 'AI 输出'} · ${e.id}] ${text}`;
      if (estimateTokens([line, ...lines.map(x => x.line)].join('\n')) <= limit) lines.push({ index: i, line });
    }
    summary = { version: 1, throughId: older[older.length - 1].id, fingerprint: hash,
      text: lines.sort((a, b) => a.index - b.index).map(x => x.line).join('\n') };
  }
  const prefix: ChatMessage[] = summary.text ? [{
    role: 'user',
    content: prefixText + summary.text,
  }] : [];
  return { messages: [...prefix, ...recent], summary };
}

export function restoreHistorySummary(messages: { meta_json: string; status: string }[]): HistorySummary | null {
  for (const message of [...messages].reverse()) {
    if (message.status !== 'done') continue;
    try {
      const s = JSON.parse(message.meta_json).historySummary;
      if (s?.version === 1 && typeof s.throughId === 'string' &&
          typeof s.fingerprint === 'string' && typeof s.text === 'string') return s;
    } catch { /* Ignore old or malformed metadata. */ }
  }
  return null;
}
