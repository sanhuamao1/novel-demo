import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import {
  activeMentions,
  targetAliases,
  type MentionTarget,
} from '../../lib/mentions';
import { now, queryAll, run, type Executor } from '../sql';
import type { ContentMentionRow, MentionSourceType } from '../types';

export async function listMentionsForSource(
  db: Executor,
  sourceType: MentionSourceType,
  sourceId: string,
): Promise<ContentMentionRow[]> {
  return queryAll<ContentMentionRow>(
    db,
    `SELECT * FROM content_mentions
      WHERE source_type = ? AND source_id = ?
      ORDER BY created_at ASC, mention_text ASC`,
    [sourceType, sourceId],
  );
}

/** Delete every confirmed mention of a source (card / chapter). */
export async function deleteMentionsForSource(
  db: Executor,
  sourceType: MentionSourceType,
  sourceId: string,
): Promise<void> {
  await db.execute('DELETE FROM content_mentions WHERE source_type = ? AND source_id = ?', [
    sourceType,
    sourceId,
  ]);
}

export type MentionInput = {
  targetItemId: string;
  mentionText: string;
  occurrenceCount: number;
};

/**
 * Replace a source's mentions with the freshly confirmed set (single
 * transaction: old rows are always dropped first).
 */
export async function replaceSourceMentions(
  db: DB,
  input: {
    bookId: string;
    sourceType: MentionSourceType;
    sourceId: string;
    mentions: MentionInput[];
  },
): Promise<void> {
  const ts = now();
  await db.transaction(async tx => {
    await deleteMentionsForSource(tx, input.sourceType, input.sourceId);
    const seen = new Set<string>();
    for (const mention of input.mentions) {
      const text = mention.mentionText.trim();
      if (!text || !mention.targetItemId) {
        continue;
      }
      const key = `${mention.targetItemId}\u0000${text}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      await run(
        tx,
        `INSERT INTO content_mentions
           (id, book_id, source_type, source_id, target_item_id, mention_text,
            occurrence_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          makeId(),
          input.bookId,
          input.sourceType,
          input.sourceId,
          mention.targetItemId,
          text,
          Math.max(0, mention.occurrenceCount),
          ts,
          ts,
        ],
      );
    }
  });
}

/**
 * Drop or refresh mentions after the body changed: texts no longer present are
 * removed, surviving ones get their occurrence count updated.
 */
export async function pruneSourceMentions(
  db: Executor,
  sourceType: MentionSourceType,
  sourceId: string,
  content: string,
): Promise<void> {
  const rows = await listMentionsForSource(db, sourceType, sourceId);
  if (rows.length === 0) {
    return;
  }
  const ts = now();
  // One pass over the body (single code-range scan) instead of re-scanning per row.
  const active = activeMentions(content, rows);
  const countById = new Map(active.map(item => [item.row.id, item.occurrenceCount]));
  for (const row of rows) {
    const count = countById.get(row.id);
    if (count === undefined) {
      await db.execute('DELETE FROM content_mentions WHERE id = ?', [row.id]);
    } else if (count !== row.occurrence_count) {
      await db.execute(
        'UPDATE content_mentions SET occurrence_count = ?, updated_at = ? WHERE id = ?',
        [count, ts, row.id],
      );
    }
  }
}

/** Every card in the book that can be mentioned, with its alias set. */
export async function listMentionTargets(db: Executor, bookId: string): Promise<MentionTarget[]> {
  const rows = await queryAll<{
    id: string;
    title: string;
    categoryName: string;
    aliases_json: string;
    content_md: string;
  }>(
    db,
    `SELECT i.id AS id, i.title AS title, c.name AS categoryName,
            i.aliases_json AS aliases_json, i.content_md AS content_md
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE i.book_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [bookId],
  );
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    categoryName: row.categoryName,
    aliases: targetAliases(row.aliases_json, row.content_md),
  }));
}
