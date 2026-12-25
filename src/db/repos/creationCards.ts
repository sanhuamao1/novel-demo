import type { DB } from '@op-engineering/op-sqlite';
import { hasNarrativeIdentityField, hasUsableCardTitle, type ParsedCard } from '../../lib/cards';
import { splitCardModule } from '../../lib/cardModule';
import { nextCopyTitle } from '../../lib/cardTitles';
import { readMessageMeta } from '../../lib/messageMeta';
import { mergeContentRefs } from '../../lib/contentRefs';
import { parseSessionConfig, serializeSessionConfig } from '../../ai/agent/session/sessionConfig';
import { createItem, getItem, saveItemIn } from './items';
import { queryAll, queryOne, run, now, type Executor } from '../sql';

type Category = { id: string; name: string; key: string | null; view: string; placement: string };

/** Write a validated draft inside the caller's transaction. Titles never identify updates. */
export async function writeCreationCard(tx: Executor, bookId: string, card: ParsedCard): Promise<string> {
  const categories = await queryAll<Category>(tx,
    'SELECT id, name, key, view, placement FROM lore_categories WHERE book_id = ? AND name = ?',
    [bookId, card.categoryName]);
  if (categories.length !== 1) throw new Error('卡片分类不存在或名称不唯一。');
  const category = categories[0];
  const content = splitCardModule(card.contentMd).template;
  if (!card.title.trim() || !content.trim()) throw new Error('卡片内容不完整。');
  if (category.placement === 'narrative' && !hasUsableCardTitle(card.title)) {
    throw new Error('叙事线需要具体名称，请在卡片标题中填写线名。');
  }
  if (category.placement === 'narrative' && hasNarrativeIdentityField(content)) {
    throw new Error('叙事线正文不要填写线名或线类型。');
  }
  if (card.initialState !== undefined && category.placement !== 'narrative') {
    throw new Error('只有叙事线可以设置初态。');
  }
  const existing = card.id
    ? await getItem(tx, card.id)
    : category.view === 'document'
      ? await queryOne<{ id: string; book_id: string; category_id: string; title: string }>(tx,
        'SELECT id, book_id, category_id, title FROM lore_items WHERE category_id = ? ORDER BY sort, created_at LIMIT 1', [category.id])
      : null;
  if (card.id && (!existing || existing.book_id !== bookId || existing.category_id !== category.id)) {
    throw new Error('待更新卡片已删除或不属于当前分类。');
  }
  if (existing) {
    await saveItemIn(tx, { id: existing.id, title: category.key === 'work' ? existing.title : card.title, contentMd: content });
    if (card.initialState !== undefined) {
      await run(tx, 'UPDATE narrative_details SET initial_state = ? WHERE line_id = ?',
        [card.initialState.trim(), existing.id]);
    }
    return existing.id;
  }
  const titles = await queryAll<{ title: string }>(tx, 'SELECT title FROM lore_items WHERE category_id = ?', [category.id]);
  const title = nextCopyTitle(card.title, new Set(titles.map(row => row.title.trim())));
  const item = await createItem(tx, { bookId, categoryId: category.id, title,
    content, initialState: card.initialState });
  return item.id;
}

/** Atomic per-message adoption, including the receipt and visible adoption state. */
export async function adoptMessageCard(db: DB, input: {
  bookId: string; sessionId?: string | null; messageId: string; index: number; card: ParsedCard;
}): Promise<string> {
  let result = '';
  await db.transaction(async tx => {
    const row = await queryOne<{ meta_json: string; session_id: string; config_json: string }>(tx,
      `SELECT m.meta_json, m.session_id, s.config_json FROM ai_messages m
       JOIN ai_sessions s ON s.id = m.session_id
       WHERE m.id = ? AND s.book_id = ? AND m.role = 'assistant' AND m.status = 'done'`,
      [input.messageId, input.bookId]);
    if (!row || (input.sessionId && input.sessionId !== row.session_id)) throw new Error('草稿不属于当前会话。');
    const meta = readMessageMeta(row.meta_json);
    const original = meta.items[input.index];
    if (meta.type !== 'cards' || !original || original.categoryName !== input.card.categoryName ||
        original.id !== input.card.id) throw new Error('草稿已失效，请重新打开。');
    const receipt = await queryOne<{ item_id: string | null }>(tx,
      'SELECT item_id FROM ai_card_adoptions WHERE message_id = ? AND card_index = ?',
      [input.messageId, input.index]);
    if (receipt) {
      if (!receipt.item_id) throw new Error('已采纳的卡片已删除。');
      result = receipt.item_id;
      return;
    }
    // Older sessions may already have adopted cards without receipts.
    if (meta.adoptedIndices.includes(input.index)) throw new Error('该草稿已采纳，请在卡片中编辑。');
    result = await writeCreationCard(tx, input.bookId, input.card);
    await run(tx, 'INSERT INTO ai_card_adoptions(message_id, card_index, item_id) VALUES (?, ?, ?)',
      [input.messageId, input.index, result]);
    const raw = JSON.parse(row.meta_json || '{}') as Record<string, unknown>;
    const entries = Array.isArray(raw.adoptedEntries) ? raw.adoptedEntries.filter(e => e && e.index !== input.index) : [];
    entries.push({ index: input.index, card: input.card });
    const indices = [...new Set([...meta.adoptedIndices, input.index])].sort((a, b) => a - b);
    await run(tx, 'UPDATE ai_messages SET meta_json = ? WHERE id = ?',
      [JSON.stringify({ ...raw, adoptedEntries: entries, adoptedIndices: indices }), input.messageId]);
    const config = parseSessionConfig(row.config_json);
    config.adoptedRefs = mergeContentRefs(config.adoptedRefs ?? [], [{ kind: 'card', id: result }]);
    await run(tx, 'UPDATE ai_sessions SET config_json = ?, updated_at = ? WHERE id = ?',
      [serializeSessionConfig(config), now(), row.session_id]);
  });
  return result;
}
