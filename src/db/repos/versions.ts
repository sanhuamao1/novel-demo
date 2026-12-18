import type { DB } from '@op-engineering/op-sqlite';
import { fnv1a, normalizeForHash } from '../../lib/hash';
import { makeId } from '../../lib/id';
import { countWords } from '../../lib/wordcount';
import { now, queryAll, queryOne, run } from '../sql';
import type { ChapterRow, ChapterVersion, VersionTrigger } from '../types';

/**
 * Snapshot the chapter's *persisted* body (never the editor's in-memory text)
 * into `chapter_snapshots`. Callers must flush pending edits first.
 */
export async function createFromChapter(
  db: DB,
  chapterId: string,
  trigger: VersionTrigger,
  note?: string | null,
): Promise<ChapterVersion> {
  const chapter = await queryOne<ChapterRow>(db, 'SELECT * FROM chapters WHERE id = ?', [
    chapterId,
  ]);
  if (!chapter) {
    throw new Error(`chapter not found: ${chapterId}`);
  }

  const id = makeId();
  const ts = now();
  const content = chapter.content;
  const wordCount = countWords(content);
  const contentHash = fnv1a(normalizeForHash(content));
  const normalizedNote = note?.trim() ? note.trim() : null;

  await run(
    db,
    `INSERT INTO chapter_snapshots
       (id, chapter_id, content, word_count, content_hash, trigger, note, locked, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [id, chapterId, content, wordCount, contentHash, trigger, normalizedNote, ts],
  );

  return {
    id,
    chapter_id: chapterId,
    content,
    word_count: wordCount,
    content_hash: contentHash,
    trigger,
    note: normalizedNote,
    locked: 0,
    created_at: ts,
  };
}

export type ChapterVersionSummary = Omit<ChapterVersion, 'content'>;

export async function listVersions(db: DB, chapterId: string): Promise<ChapterVersion[]> {
  return queryAll<ChapterVersion>(
    db,
    'SELECT * FROM chapter_snapshots WHERE chapter_id = ? ORDER BY created_at DESC, id DESC',
    [chapterId],
  );
}

/** Version metadata without the snapshot content (for list screens). */
export async function listVersionSummaries(
  db: DB,
  chapterId: string,
): Promise<ChapterVersionSummary[]> {
  return queryAll<ChapterVersionSummary>(
    db,
    `SELECT id, chapter_id, word_count, content_hash, trigger, note, locked, created_at
       FROM chapter_snapshots
      WHERE chapter_id = ?
      ORDER BY created_at DESC, id DESC`,
    [chapterId],
  );
}

export async function getVersion(db: DB, id: string): Promise<ChapterVersion | null> {
  return queryOne<ChapterVersion>(db, 'SELECT * FROM chapter_snapshots WHERE id = ?', [id]);
}

/** Empty / whitespace-only notes are stored as NULL. */
export async function setVersionNote(db: DB, id: string, note: string): Promise<void> {
  await run(db, 'UPDATE chapter_snapshots SET note = ? WHERE id = ?', [
    note.trim() ? note.trim() : null,
    id,
  ]);
}

export async function deleteVersion(db: DB, id: string): Promise<void> {
  await run(db, 'DELETE FROM chapter_snapshots WHERE id = ?', [id]);
}
