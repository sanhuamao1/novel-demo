import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, queryOne, run, type Executor } from '../sql';
import { requireCard } from './relations';

export type ChapterCharacterWay = 'actual' | 'mentioned' | 'flashback' | 'other';

export type ChapterCharacterLink = {
  chapter_id: string;
  character_id: string;
  way: ChapterCharacterWay;
  character_title: string;
  category_id: string;
  category_name: string;
};

export async function listChapterCharacters(
  db: Executor,
  chapterId: string,
): Promise<ChapterCharacterLink[]> {
  return queryAll<ChapterCharacterLink>(
    db,
    `SELECT cc.chapter_id AS chapter_id, cc.character_id AS character_id,
            cc.way AS way, i.title AS character_title,
            i.category_id AS category_id, c.name AS category_name
       FROM chapter_characters cc
       JOIN lore_items i ON i.id = cc.character_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE cc.chapter_id = ?
      ORDER BY i.sort ASC, i.created_at ASC`,
    [chapterId],
  );
}

export async function addChapterCharacter(
  db: DB,
  input: { chapterId: string; characterId: string; way: ChapterCharacterWay },
): Promise<void> {
  await db.transaction(async tx => {
    const chapter = await queryOne<{ book_id: string }>(
      tx,
      'SELECT book_id FROM chapters WHERE id = ?',
      [input.chapterId],
    );
    if (!chapter) {
      throw new Error('关联的章节不存在。');
    }
    const character = await requireCard(tx, input.characterId, 'character');
    if (chapter.book_id !== character.book_id) {
      throw new Error('不能关联不同作品的内容。');
    }
    const existing = await queryOne<{ chapter_id: string }>(
      tx,
      'SELECT chapter_id FROM chapter_characters WHERE chapter_id = ? AND character_id = ?',
      [input.chapterId, input.characterId],
    );
    if (existing) {
      throw new Error('该人物已关联此章节。');
    }
    await run(
      tx,
      'INSERT INTO chapter_characters (chapter_id, character_id, way) VALUES (?, ?, ?)',
      [input.chapterId, input.characterId, input.way],
    );
  });
}

export async function removeChapterCharacter(
  db: Executor,
  input: { chapterId: string; characterId: string },
): Promise<void> {
  await run(
    db,
    'DELETE FROM chapter_characters WHERE chapter_id = ? AND character_id = ?',
    [input.chapterId, input.characterId],
  );
}
