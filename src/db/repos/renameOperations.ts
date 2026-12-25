import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { normalizeAliases, parseAliases, serializeAliases } from '../../lib/aliases';
import { now, queryAll, queryOne, run, type Executor } from '../sql';
import { pruneSourceMentions } from './mentions';

export type RenameTarget = {
  type: 'lore_item' | 'chapter';
  id: string;
  title: string;
  field: 'content_md' | 'content' | 'outline';
  count: number;
  confirmed: boolean;
  selected: boolean;
  snapshot: string;
};
export type RenamePreview = {
  id: string;
  cardId: string;
  oldTitle: string;
  newTitle: string;
  keepOldAlias: boolean;
  applied: boolean;
  targets: RenameTarget[];
};
type OperationRow = {
  id: string; book_id: string; card_id: string; old_title: string; new_title: string;
  keep_old_alias: number; targets_json: string; status: string;
};

function decode(row: OperationRow): RenamePreview {
  let targets: RenameTarget[] = [];
  try { targets = JSON.parse(row.targets_json) as RenameTarget[]; } catch { /* Invalid snapshots are rejected on apply. */ }
  return { id: row.id, cardId: row.card_id, oldTitle: row.old_title,
    newTitle: row.new_title, keepOldAlias: row.keep_old_alias === 1,
    applied: row.status === 'applied', targets };
}

export async function getRenamePreview(db: Executor, messageId: string): Promise<RenamePreview | null> {
  const row = await queryOne<OperationRow>(db,
    'SELECT * FROM ai_rename_operations WHERE message_id = ?', [messageId]);
  return row ? decode(row) : null;
}

export async function prepareRename(db: DB, input: {
  messageId: string; bookId: string; cardId: string; newTitle: string; keepOldAlias: boolean;
}): Promise<RenamePreview> {
  const existing = await getRenamePreview(db, input.messageId);
  if (existing) return existing;
  const card = await queryOne<{ title: string }>(db,
    'SELECT title FROM lore_items WHERE id = ? AND book_id = ?', [input.cardId, input.bookId]);
  const newTitle = input.newTitle.trim();
  if (!card || !newTitle || newTitle === '未命名' || newTitle === card.title) {
    throw new Error('改名目标或新名称无效。');
  }
  const [items, chapters, mentions] = await Promise.all([
    queryAll<{ id: string; title: string; content_md: string }>(db,
      'SELECT id, title, content_md FROM lore_items WHERE book_id = ?', [input.bookId]),
    queryAll<{ id: string; title: string; content: string; outline: string }>(db,
      'SELECT id, title, content, outline FROM chapters WHERE book_id = ?', [input.bookId]),
    queryAll<{ source_type: string; source_id: string; occurrence_count: number }>(db,
      'SELECT source_type, source_id, occurrence_count FROM content_mentions WHERE book_id = ? AND target_item_id = ? AND mention_text = ?',
      [input.bookId, input.cardId, card.title]),
  ]);
  const confirmed = new Map(mentions.map(m => [`${m.source_type}:${m.source_id}`, m.occurrence_count]));
  const targets: RenameTarget[] = [];
  const add = (type: RenameTarget['type'], id: string, title: string,
    field: RenameTarget['field'], snapshot: string) => {
    const count = snapshot.split(card.title).length - 1;
    if (!count) return;
    const known = confirmed.has(`${type}:${id}`);
    targets.push({ type, id, title, field, count, confirmed: known,
      selected: false, snapshot });
  };
  for (const item of items) add('lore_item', item.id, item.title, 'content_md', item.content_md);
  for (const chapter of chapters) {
    add('chapter', chapter.id, chapter.title, 'content', chapter.content);
    add('chapter', chapter.id, chapter.title, 'outline', chapter.outline);
  }
  for (const target of targets) {
    const sourceKey = `${target.type}:${target.id}`;
    const total = targets.filter(other => `${other.type}:${other.id}` === sourceKey)
      .reduce((sum, other) => sum + other.count, 0);
    target.selected = target.confirmed && confirmed.get(sourceKey) === total;
  }
  const id = makeId();
  await run(db, `INSERT INTO ai_rename_operations
    (id, message_id, book_id, card_id, old_title, new_title, keep_old_alias,
     targets_json, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
  [id, input.messageId, input.bookId, input.cardId, card.title, newTitle,
    input.keepOldAlias ? 1 : 0, JSON.stringify(targets), now()]);
  return { id, cardId: input.cardId, oldTitle: card.title, newTitle,
    keepOldAlias: input.keepOldAlias, applied: false, targets };
}

export async function applyRename(db: DB, operationId: string,
  selected: { type: RenameTarget['type']; id: string; field: RenameTarget['field'] }[],
): Promise<RenamePreview> {
  await db.transaction(async tx => {
    const row = await queryOne<OperationRow>(tx,
      'SELECT * FROM ai_rename_operations WHERE id = ?', [operationId]);
    if (!row) throw new Error('改名预览不存在。');
    if (row.status === 'applied') return;
    const preview = decode(row);
    const card = await queryOne<{ title: string; aliases_json: string }>(tx,
      'SELECT title, aliases_json FROM lore_items WHERE id = ? AND book_id = ?', [row.card_id, row.book_id]);
    if (!card || card.title !== row.old_title) throw new Error('名称已经变化，请重新发起改名。');
    const allowed = new Set(preview.targets.map(t => `${t.type}:${t.id}:${t.field}`));
    const wanted = new Set(selected.map(t => `${t.type}:${t.id}:${t.field}`));
    if ([...wanted].some(key => !allowed.has(key))) throw new Error('改名范围无效。');
    for (const target of preview.targets.filter(t => wanted.has(`${t.type}:${t.id}:${t.field}`))) {
      const table = target.type === 'chapter' ? 'chapters' : 'lore_items';
      const actual = await queryOne<{ body: string }>(tx,
        `SELECT ${target.field} AS body FROM ${table} WHERE id = ? AND book_id = ?`,
        [target.id, row.book_id]);
      if (!actual || actual.body !== target.snapshot) throw new Error('资料已变化，请重新发起改名。');
    }
    const aliases = row.keep_old_alias ? normalizeAliases([...parseAliases(card.aliases_json), row.old_title])
      : parseAliases(card.aliases_json);
    await run(tx, 'UPDATE lore_items SET title = ?, aliases_json = ?, updated_at = ? WHERE id = ?',
      [row.new_title, serializeAliases(aliases), now(), row.card_id]);
    const changedSources = new Set<string>();
    for (const target of preview.targets.filter(t => wanted.has(`${t.type}:${t.id}:${t.field}`))) {
      const table = target.type === 'chapter' ? 'chapters' : 'lore_items';
      await run(tx, `UPDATE ${table} SET ${target.field} = ?, updated_at = ? WHERE id = ?`,
        [target.snapshot.replaceAll(row.old_title, row.new_title), now(), target.id]);
      changedSources.add(`${target.type}:${target.id}`);
    }
    for (const key of changedSources) {
      const [type, id] = key.split(':') as [RenameTarget['type'], string];
      await run(tx, `UPDATE OR IGNORE content_mentions SET mention_text = ?, updated_at = ?
        WHERE book_id = ? AND source_type = ? AND source_id = ?
          AND target_item_id = ? AND mention_text = ?`,
        [row.new_title, now(), row.book_id, type, id, row.card_id, row.old_title]);
      await run(tx, `DELETE FROM content_mentions WHERE book_id = ? AND source_type = ?
        AND source_id = ? AND target_item_id = ? AND mention_text = ?`,
        [row.book_id, type, id, row.card_id, row.old_title]);
      const source = type === 'chapter'
        ? await queryOne<{ body: string }>(tx, 'SELECT content || char(10) || outline AS body FROM chapters WHERE id = ?', [id])
        : await queryOne<{ body: string }>(tx, 'SELECT content_md AS body FROM lore_items WHERE id = ?', [id]);
      await pruneSourceMentions(tx, type, id, source?.body ?? '');
    }
    await run(tx, "UPDATE ai_rename_operations SET status = 'applied', applied_at = ? WHERE id = ?",
      [now(), operationId]);
  });
  const row = await queryOne<OperationRow>(db, 'SELECT * FROM ai_rename_operations WHERE id = ?', [operationId]);
  if (!row) throw new Error('改名操作不存在。');
  return decode(row);
}
