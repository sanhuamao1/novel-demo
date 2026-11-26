import type { DB } from '@op-engineering/op-sqlite';
import { now, queryAll, queryOne, run } from '../sql';
import type { LoreItemRow, MdTemplateRow, SceneRow } from '../types';

/** Per-book scenes for the category's "生成场景" picker (M7 extends this). */
export async function listBookScenes(db: DB, bookId: string): Promise<SceneRow[]> {
  return queryAll<SceneRow>(
    db,
    'SELECT * FROM scenes WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
  );
}

export async function getScene(db: DB, id: string): Promise<SceneRow | null> {
  return queryOne<SceneRow>(db, 'SELECT * FROM scenes WHERE id = ?', [id]);
}

/** Scenes of a type: a book's own scenes when `bookId` is set, else globals. */
export async function listByType(
  db: DB,
  bookId: string | null,
  type: SceneRow['type'],
): Promise<SceneRow[]> {
  if (bookId) {
    return queryAll<SceneRow>(
      db,
      'SELECT * FROM scenes WHERE book_id = ? AND type = ? ORDER BY sort ASC, created_at ASC',
      [bookId, type],
    );
  }
  return queryAll<SceneRow>(
    db,
    'SELECT * FROM scenes WHERE book_id IS NULL AND type = ? ORDER BY sort ASC, created_at ASC',
    [type],
  );
}

export async function countScenesForBook(db: DB, bookId: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    db,
    'SELECT COUNT(*) AS n FROM scenes WHERE book_id = ? OR book_id IS NULL',
    [bookId],
  );
  return Number(row?.n ?? 0);
}

export async function updateSystemPrompt(db: DB, id: string, prompt: string): Promise<void> {
  await run(db, 'UPDATE scenes SET system_prompt = ?, updated_at = ? WHERE id = ?', [
    prompt,
    now(),
    id,
  ]);
}

export async function listSceneTemplates(db: DB, sceneId: string): Promise<MdTemplateRow[]> {
  return queryAll<MdTemplateRow>(
    db,
    `SELECT t.* FROM scene_templates st
       JOIN md_templates t ON t.id = st.template_id
      WHERE st.scene_id = ?
      ORDER BY st.sort ASC, t.sort ASC`,
    [sceneId],
  );
}

export async function setTemplates(db: DB, sceneId: string, ids: string[]): Promise<void> {
  await db.transaction(async tx => {
    await tx.execute('DELETE FROM scene_templates WHERE scene_id = ?', [sceneId]);
    for (let i = 0; i < ids.length; i++) {
      await tx.execute(
        'INSERT INTO scene_templates (scene_id, template_id, sort) VALUES (?, ?, ?)',
        [sceneId, ids[i], i],
      );
    }
  });
}

export async function listSceneCards(db: DB, sceneId: string): Promise<LoreItemRow[]> {
  return queryAll<LoreItemRow>(
    db,
    `SELECT i.* FROM scene_cards sc
       JOIN lore_items i ON i.id = sc.item_id
      WHERE sc.scene_id = ?
      ORDER BY sc.sort ASC, i.sort ASC`,
    [sceneId],
  );
}

export async function setCards(db: DB, sceneId: string, ids: string[]): Promise<void> {
  await db.transaction(async tx => {
    await tx.execute('DELETE FROM scene_cards WHERE scene_id = ?', [sceneId]);
    for (let i = 0; i < ids.length; i++) {
      await tx.execute('INSERT INTO scene_cards (scene_id, item_id, sort) VALUES (?, ?, ?)', [
        sceneId,
        ids[i],
        i,
      ]);
    }
  });
}
