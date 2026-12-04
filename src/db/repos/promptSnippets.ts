import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run, type Scalar } from '../sql';
import type { PromptSnippetRow } from '../types';

/** Snippets visible to a book: its own plus global (`book_id IS NULL`). */
export async function listSnippets(db: DB, bookId: string | null): Promise<PromptSnippetRow[]> {
  if (!bookId) {
    return queryAll<PromptSnippetRow>(
      db,
      'SELECT * FROM prompt_snippets WHERE book_id IS NULL ORDER BY sort ASC, created_at ASC',
    );
  }
  return queryAll<PromptSnippetRow>(
    db,
    `SELECT * FROM prompt_snippets
      WHERE book_id = ? OR book_id IS NULL
      ORDER BY sort ASC, created_at ASC`,
    [bookId],
  );
}

export async function getSnippet(db: DB, id: string): Promise<PromptSnippetRow | null> {
  return queryOne<PromptSnippetRow>(db, 'SELECT * FROM prompt_snippets WHERE id = ?', [id]);
}

export async function listSnippetsByIds(
  db: DB,
  ids: string[],
): Promise<PromptSnippetRow[]> {
  if (ids.length === 0) {
    return [];
  }
  const placeholders = ids.map(() => '?').join(', ');
  const rows = await queryAll<PromptSnippetRow>(
    db,
    `SELECT * FROM prompt_snippets WHERE id IN (${placeholders})`,
    ids,
  );
  const byId = new Map(rows.map(row => [row.id, row]));
  return ids.map(id => byId.get(id)).filter((row): row is PromptSnippetRow => !!row);
}

export async function createSnippet(
  db: DB,
  input: { bookId: string | null; name: string; content: string },
): Promise<PromptSnippetRow> {
  const id = makeId();
  const ts = now();
  const name = input.name.trim() || '新提示词';
  const sort =
    input.bookId === null
      ? await nextSort(db, 'prompt_snippets', 'book_id IS NULL')
      : await nextSort(db, 'prompt_snippets', 'book_id = ?', [input.bookId]);
  await run(
    db,
    `INSERT INTO prompt_snippets (id, book_id, name, content, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.bookId, name, input.content, sort, ts, ts],
  );
  return {
    id,
    book_id: input.bookId,
    name,
    content: input.content,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export type SnippetPatch = Partial<{ name: string; content: string }>;

export async function updateSnippet(
  db: DB,
  id: string,
  patch: SnippetPatch,
): Promise<void> {
  const sets: string[] = [];
  const params: Scalar[] = [];
  if (patch.name !== undefined) {
    sets.push('name = ?');
    params.push(patch.name);
  }
  if (patch.content !== undefined) {
    sets.push('content = ?');
    params.push(patch.content);
  }
  if (sets.length === 0) {
    return;
  }
  sets.push('updated_at = ?');
  params.push(now(), id);
  await run(db, `UPDATE prompt_snippets SET ${sets.join(', ')} WHERE id = ?`, params);
}

export async function deleteSnippet(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM prompt_snippets WHERE id = ?', [id]);
}
