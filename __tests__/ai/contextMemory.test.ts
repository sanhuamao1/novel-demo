import { contextBudget, estimateMessages, trimToolResults } from '../../src/ai/context/budget/contextBudget';
import { compactHistory, type HistoryEntry, restoreHistorySummary } from '../../src/ai/context/turn/historyMemory';
import { parseTaskState } from '../../src/ai/agent/task/taskState';
import { loadBookMemory, saveBookMemory } from '../../src/ai/context/turn/bookMemory';
import type { DB } from '@op-engineering/op-sqlite';

const entry = (id: string, role: 'user' | 'assistant', original: string): HistoryEntry =>
  ({ id, original, message: { role, content: original } });

test('budget reserves output and counts tool definitions and results', () => {
  const budget = contextBudget('unknown', 999999, 10000);
  expect(budget.input).toBe(10000);
  expect(budget.output).toBeLessThan(budget.window);
  const messages = [{ role: 'tool' as const, tool_call_id: 'a', content: '资料'.repeat(500) }];
  const trimmed = trimToolResults(messages, 100);
  expect(trimmed[0].tool_call_id).toBe('a');
  expect(estimateMessages(trimmed)).toBeLessThan(estimateMessages(messages));
  expect(messages[0].content.length).toBe(1000);
});

test('compaction retains latest request, attributes excerpts and rejects changed cache', () => {
  const entries = Array.from({ length: 12 }, (_, i) =>
    entry(String(i), i % 2 ? 'assistant' : 'user', '内容'.repeat(45)));
  const first = compactHistory(entries, 400);
  expect(first.summary?.text).toContain('用户原话');
  expect(first.messages[first.messages.length - 1]).toEqual(entries[11].message);
  expect(estimateMessages(first.messages)).toBeLessThanOrEqual(400);
  entries[0] = entry('0', 'user', '修改'.repeat(45));
  const second = compactHistory(entries, 400, first.summary);
  expect(second.summary?.fingerprint).not.toBe(first.summary?.fingerprint);
  expect(restoreHistorySummary([{ status: 'done', meta_json: JSON.stringify({ historySummary: second.summary }) }]))
    .toEqual(second.summary);
});

test('book scope requires user evidence and cannot promote AI proposals', () => {
  const state = {
    version: 1, goal: '创作', status: 'active', questions: [],
    decisions: [
      { key: 'tone', value: '克制', source: 'user', scope: 'book', evidence: '长期记住克制' },
      { key: 'name', value: '林', source: 'user', scope: 'book', evidence: '不存在' },
      { key: 'plot', value: '梦境', source: 'ai_proposal', scope: 'book', evidence: '长期记住克制' },
    ],
  };
  const parsed = parseTaskState(state, '请长期记住克制');
  expect(parsed?.decisions[0].scope).toBe('book');
  expect(parsed?.decisions[1].source).toBe('ai_proposal');
  expect(parsed?.decisions[1].scope).toBeUndefined();
  expect(parsed?.decisions[2].scope).toBeUndefined();
});

test('book memory writes only confirmed decisions and scopes reads and deletion to the book', async () => {
  const execute = jest.fn().mockResolvedValue({ rows: [], rowsAffected: 1 });
  const db = { execute } as unknown as DB;
  const state = parseTaskState({
    version: 1, goal: '写作', status: 'active', questions: [],
    decisions: [
      { key: 'tone', value: '克制', source: 'user', scope: 'book', evidence: '长期记住克制' },
      { key: 'plot', value: '梦境', source: 'ai_proposal' },
    ],
  }, '请长期记住克制');
  await saveBookMemory(db, 'book-a', 'message-a', '请长期记住克制', state);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(execute.mock.calls[0][1].slice(0, 4)).toEqual(['book-a', 'tone', '克制', 'message-a']);
  await loadBookMemory(db, 'book-b');
  expect(execute.mock.calls[1][1]).toEqual(['book-b']);
  await loadBookMemory(db, null);
  expect(execute).toHaveBeenCalledTimes(2);
  const forget = parseTaskState({
    version: 1, goal: '写作', status: 'active', questions: [], decisions: [],
    forgetBookMemory: [{ key: 'tone', evidence: '忘记基调' }],
  }, '请忘记基调');
  await saveBookMemory(db, 'book-a', 'message-b', '请忘记基调', forget);
  expect(execute.mock.calls[2][1]).toEqual(['book-a', 'tone']);
});
