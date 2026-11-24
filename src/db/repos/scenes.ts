import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, queryOne } from '../sql';
import type { SceneRow } from '../types';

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
