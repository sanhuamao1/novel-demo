import type { DB } from '@op-engineering/op-sqlite';
import { readMessageMeta } from '../../lib/messageMeta';
import type { ConnectionRef, ConnectionSuggestion } from '../../domain/narrative/connectionPlan';
import { splitCardModule } from '../../lib/cardModule';
import { hasNarrativeIdentityField, hasUsableCardTitle } from '../../lib/cards';
import { createItem, getItem } from './items';
import { createNarrativeBeatIn } from './narrativeBeats';
import { requireCard } from './relations';
import { now, queryAll, queryOne, run, type Executor } from '../sql';

export type ReviewState = {
  revision: number;
  order: string[];
  rejected: string[];
  edits: Record<string, Pick<ConnectionSuggestion, 'changeType' | 'changeDescription' | 'stateBefore' | 'stateAfter'>>;
};
type Receipt = { kind: string; local_key: string; item_id: string | null; beat_id: string | null };

async function source(db: Executor, messageId: string, bookId: string) {
  const row = await queryOne<{ meta_json: string }>(db, `SELECT m.meta_json FROM ai_messages m
    JOIN ai_sessions s ON s.id = m.session_id WHERE m.id = ? AND s.book_id = ?
    AND m.role = 'assistant' AND m.status = 'done'`, [messageId, bookId]);
  if (!row) throw new Error('关联建议不存在或不属于当前作品。');
  const meta = readMessageMeta(row.meta_json);
  if (meta.type !== 'connections' || !meta.plan) throw new Error('关联建议格式无效。');
  return { ...meta, plan: meta.plan };
}

async function reviewState(db: Executor, messageId: string, keys: string[]): Promise<ReviewState> {
  const row = await queryOne<{ state_json: string }>(db, 'SELECT state_json FROM ai_connection_reviews WHERE message_id = ?', [messageId]);
  if (!row) return { revision: 0, order: keys, rejected: [], edits: {} };
  const state = JSON.parse(row.state_json) as ReviewState;
  if (!Array.isArray(state.order) || state.order.length !== keys.length ||
      new Set(state.order).size !== keys.length || state.order.some(k => !keys.includes(k)) ||
      !Array.isArray(state.rejected) || state.rejected.some(k => !keys.includes(k)) ||
      !Number.isInteger(state.revision) || !state.edits || typeof state.edits !== 'object') {
    throw new Error('关联确认记录无效。');
  }
  return state;
}

async function receipts(db: Executor, messageId: string): Promise<Receipt[]> {
  return queryAll(db, 'SELECT kind, local_key, item_id, beat_id FROM ai_connection_receipts WHERE message_id = ?', [messageId]);
}

export async function loadConnectionReview(db: Executor, messageId: string, bookId: string) {
  const meta = await source(db, messageId, bookId);
  const state = await reviewState(db, messageId, meta.plan.suggestions.map(s => s.key));
  const saved = await receipts(db, messageId);
  const titles: Record<string, string> = {};
  for (const s of meta.plan.suggestions) {
    for (const r of [s.line, s.event]) {
      const id = r.kind === 'card' ? r.id : saved.find(v => v.kind === 'draft' && v.local_key === r.key)?.item_id;
      if (id) {
        const item = await getItem(db, id);
        if (item?.book_id === bookId) titles[id] = item.title;
      }
    }
  }
  return { meta, state, saved, titles };
}

function validateState(state: ReviewState, keys: string[], prior: ReviewState, saved: Receipt[]) {
  if (state.revision !== prior.revision || state.order.length !== keys.length ||
      new Set(state.order).size !== keys.length || state.order.some(k => !keys.includes(k)) ||
      state.rejected.some(k => !keys.includes(k) || saved.some(r => r.kind === 'beat' && r.local_key === k))) {
    throw new Error('确认记录已变化，请重新加载。');
  }
  for (const [key, edit] of Object.entries(state.edits)) {
    if (!keys.includes(key) || !edit || ['changeType', 'changeDescription', 'stateBefore', 'stateAfter']
      .some(k => typeof edit[k as keyof typeof edit] !== 'string' || edit[k as keyof typeof edit].length > 10000)) {
      throw new Error('变化内容无效。');
    }
  }
}

/** Save review and optional adoption together. Receipts survive retries and retain tombstones on deletion. */
export async function saveConnectionReview(db: DB, input: {
  messageId: string; bookId: string; state: ReviewState; confirmKey?: string;
}): Promise<void> {
  await db.transaction(async tx => {
    const { messageId, bookId, state, confirmKey } = input;
    const meta = await source(tx, messageId, bookId);
    const keys = meta.plan.suggestions.map(s => s.key);
    const prior = await reviewState(tx, messageId, keys);
    const saved = await receipts(tx, messageId);
    // A response lost after commit may be retried with the old revision.
    if (confirmKey && saved.some(r => r.kind === 'beat' && r.local_key === confirmKey)) {
      const receipt = saved.find(r => r.kind === 'beat' && r.local_key === confirmKey)!;
      if (!receipt.beat_id) throw new Error('已关联的节点已删除。');
      return;
    }
    validateState(state, keys, prior, saved);
    if (confirmKey) {
      if (state.rejected.includes(confirmKey)) throw new Error('请先恢复被拒绝的建议。');
      const suggestion = meta.plan.suggestions.find(s => s.key === confirmKey);
      if (!suggestion) throw new Error('建议不存在。');
      async function resolve(ref: ConnectionRef, kind: 'event' | 'narrative_line'): Promise<string> {
        let id: string;
        if (ref.kind === 'card') id = ref.id;
        else {
          const receipt = saved.find(r => r.kind === 'draft' && r.local_key === ref.key);
          if (receipt) {
            if (!receipt.item_id) throw new Error('已采纳的草稿卡片已删除。');
            id = receipt.item_id;
          } else {
            const drafts = meta.items.filter(c => c.draftKey === ref.key && !c.id);
            if (drafts.length !== 1) throw new Error('草稿引用无效。');
            const draft = drafts[0];
            const categories = await queryAll<{ id: string; key: string | null; placement: string }>(tx,
              'SELECT id, key, placement FROM lore_categories WHERE book_id = ? AND name = ?', [bookId, draft.categoryName]);
            if (categories.length !== 1 || (kind === 'event' ? categories[0].key !== 'event' : categories[0].placement !== 'narrative')) {
              throw new Error('草稿分类不符合关联要求。');
            }
            const content = splitCardModule(draft.contentMd).template;
            if (!draft.title.trim() || !content) throw new Error('草稿内容不完整。');
            if (kind === 'narrative_line' && !hasUsableCardTitle(draft.title)) {
              throw new Error('叙事线需要具体名称，请在卡片标题中填写线名。');
            }
            if (kind === 'narrative_line' && hasNarrativeIdentityField(content)) {
              throw new Error('叙事线正文不要填写线名或线类型。');
            }
            const item = await createItem(tx, { bookId, categoryId: categories[0].id, title: draft.title, content,
              initialState: kind === 'narrative_line' ? draft.initialState : undefined });
            id = item.id;
            await run(tx, 'INSERT INTO ai_connection_receipts(message_id, kind, local_key, item_id) VALUES (?, ?, ?, ?)',
              [messageId, 'draft', ref.key, id]);
            saved.push({ kind: 'draft', local_key: ref.key, item_id: id, beat_id: null });
          }
        }
        const card = await requireCard(tx, id, kind);
        if (card.book_id !== bookId) throw new Error('不能关联其他作品的卡片。');
        return id;
      }
      const lineId = await resolve(suggestion.line, 'narrative_line');
      const eventId = await resolve(suggestion.event, 'event');
      const edit = state.edits[confirmKey] ?? suggestion;
      const beat = await createNarrativeBeatIn(tx, { lineId, eventId, changeType: edit.changeType,
        changeDescription: edit.changeDescription, stateBefore: edit.stateBefore,
        stateAfter: edit.stateAfter });
      await run(tx, 'INSERT INTO ai_connection_receipts(message_id, kind, local_key, beat_id) VALUES (?, ?, ?, ?)',
        [messageId, 'beat', confirmKey, beat.id]);
      saved.push({ kind: 'beat', local_key: confirmKey, item_id: null, beat_id: beat.id });
    }
    // Reorder only this review's confirmed nodes, preserving other nodes' slots.
    const ordered = state.order.flatMap(key => {
      const receipt = saved.find(r => r.kind === 'beat' && r.local_key === key);
      return receipt?.beat_id ? [receipt.beat_id] : [];
    });
    const byLine = new Map<string, string[]>();
    for (const id of ordered) {
      const beat = await queryOne<{ line_id: string }>(tx, 'SELECT line_id FROM narrative_beats WHERE id = ?', [id]);
      if (!beat) throw new Error('已关联的节点已删除。');
      byLine.set(beat.line_id, [...(byLine.get(beat.line_id) ?? []), id]);
    }
    for (const [lineId, ids] of byLine) {
      const all = await queryAll<{ id: string }>(tx, 'SELECT id FROM narrative_beats WHERE line_id = ? ORDER BY sort, created_at, id', [lineId]);
      const slots = new Set(ids);
      let index = 0;
      for (let i = 0; i < all.length; i++) {
        const id = slots.has(all[i].id) ? ids[index++] : all[i].id;
        await run(tx, 'UPDATE narrative_beats SET sort = ?, updated_at = ? WHERE id = ? AND line_id = ?', [i, now(), id, lineId]);
      }
    }
    const next = { ...state, revision: prior.revision + 1 };
    await run(tx, `INSERT OR REPLACE INTO ai_connection_reviews(message_id, state_json) VALUES (?, ?)`,
      [messageId, JSON.stringify(next)]);
  });
}
