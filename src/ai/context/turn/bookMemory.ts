import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, run } from '../../../db/sql';
import type { TaskState } from '../../agent/task/taskState';

/** Only explicitly book-scoped author decisions are eligible for cross-session reuse. */
export async function loadBookMemory(db: DB, bookId: string | null): Promise<string> {
  if (!bookId) return '';
  const rows = await queryAll<{ memory_key: string; value: string; source_message_id: string | null }>(db,
    'SELECT memory_key, value, source_message_id FROM ai_book_memory WHERE book_id = ? ORDER BY updated_at DESC LIMIT 30', [bookId]);
  return rows.length ? '本作品已确认的长期决策。当前用户指令和最新作品资料优先。\n' +
    rows.map(row => `- ${row.memory_key}：${row.value} [来源 ${row.source_message_id ?? '已删除消息'}]`).join('\n') : '';
}

/** Save only decisions supported by the current author's actual message. */
export async function saveBookMemory(db: DB, bookId: string | null, messageId: string,
  userText: string, state: TaskState | null): Promise<void> {
  if (!bookId || !state) return;
  for (const item of state.forgetBookMemory ?? []) {
    if (item.evidence.trim() && userText.includes(item.evidence)) {
      await run(db, 'DELETE FROM ai_book_memory WHERE book_id = ? AND memory_key = ?', [bookId, item.key]);
    }
  }
  for (const decision of state.decisions) {
    if (decision.source !== 'user' || decision.scope !== 'book' ||
        !decision.evidence?.trim() || !userText.includes(decision.evidence)) continue;
    await run(db, `INSERT INTO ai_book_memory (book_id, memory_key, value, source_message_id, updated_at)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(book_id, memory_key) DO UPDATE SET
      value = excluded.value, source_message_id = excluded.source_message_id, updated_at = excluded.updated_at`,
    [bookId, decision.key, decision.value, messageId, Date.now()]);
  }
}
