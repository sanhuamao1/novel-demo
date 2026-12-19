import type { DB } from '@op-engineering/op-sqlite';
import { CATEGORY } from '../../lib/keys';
import { isDuplicateRelation, isRelationDirection } from '../../lib/relations';
import { makeId } from '../../lib/id';
import { nextSort, now, queryAll, queryOne, run, type Executor } from '../sql';
import type {
  LoreRelationRow,
  LoreRelationWithPosition,
  RelationDirection,
} from '../types';

export type RelationInput = {
  sourceItemId: string;
  targetItemId: string;
  direction: RelationDirection;
  description?: string;
  note?: string | null;
  sort?: number;
};

export type RelationPatch = Partial<{
  sourceItemId: string;
  targetItemId: string;
  direction: RelationDirection;
  description: string;
  note: string | null;
  sort: number;
}>;

type ItemCardRow = {
  id: string;
  book_id: string;
  title: string;
  category_id: string;
  category_key: string | null;
  category_placement: string;
  category_name: string;
};

export async function getItemCard(db: Executor, id: string): Promise<ItemCardRow | null> {
  return queryOne<ItemCardRow>(
    db,
    `SELECT i.id AS id, i.book_id AS book_id, i.title AS title,
            i.category_id AS category_id, c.key AS category_key,
            c.placement AS category_placement, c.name AS category_name
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE i.id = ?`,
    [id],
  );
}

export function cardMatchesKind(
  card: Pick<ItemCardRow, 'category_key' | 'category_placement'>,
  kind: 'event' | 'character' | 'place' | 'volume' | 'narrative_line',
): boolean {
  switch (kind) {
    case 'event':
      return card.category_key === CATEGORY.event;
    case 'character':
      return card.category_key === CATEGORY.character;
    case 'place':
      return card.category_key === CATEGORY.place;
    case 'volume':
      return card.category_key === CATEGORY.outline_volume;
    case 'narrative_line':
      return card.category_placement === 'narrative';
  }
}

export async function requireCard(
  db: Executor,
  id: string,
  kind?: 'event' | 'character' | 'place' | 'volume' | 'narrative_line',
): Promise<ItemCardRow> {
  const card = await getItemCard(db, id);
  if (!card) {
    throw new Error('关联的卡片不存在。');
  }
  if (kind && !cardMatchesKind(card, kind)) {
    throw new Error('卡片类型不符合该关联的要求。');
  }
  return card;
}

export function assertSameBook(a: ItemCardRow, b: ItemCardRow): void {
  if (a.book_id !== b.book_id) {
    throw new Error('不能关联不同作品的内容。');
  }
}

async function findDuplicateRelation(
  db: Executor,
  input: { sourceItemId: string; targetItemId: string; direction: RelationDirection; description: string },
  excludeId?: string,
): Promise<boolean> {
  const rows = await queryAll<LoreRelationRow>(
    db,
    `SELECT * FROM lore_relations
      WHERE direction = ? AND description = ?
        AND ((source_item_id = ? AND target_item_id = ?)
          OR (source_item_id = ? AND target_item_id = ?))`,
    [
      input.direction,
      input.description,
      input.sourceItemId,
      input.targetItemId,
      input.targetItemId,
      input.sourceItemId,
    ],
  );
  return rows.some(
    row =>
      row.id !== excludeId &&
      isDuplicateRelation(row, {
        source_item_id: input.sourceItemId,
        target_item_id: input.targetItemId,
        direction: input.direction,
        description: input.description,
      }),
  );
}

export async function createRelation(db: DB, input: RelationInput): Promise<LoreRelationRow> {
  if (!isRelationDirection(input.direction)) {
    throw new Error('无效的关系方向。');
  }
  if (input.sourceItemId === input.targetItemId) {
    throw new Error('不能把卡片关联到自己。');
  }
  const description = (input.description ?? '').trim();
  const note = input.note?.trim() || null;
  let created: LoreRelationRow | null = null;

  await db.transaction(async tx => {
    const source = await requireCard(tx, input.sourceItemId);
    const target = await requireCard(tx, input.targetItemId);
    assertSameBook(source, target);
    if (await findDuplicateRelation(tx, {
      sourceItemId: source.id,
      targetItemId: target.id,
      direction: input.direction,
      description,
    })) {
      throw new Error('已存在相同的关系。');
    }
    const id = makeId();
    const ts = now();
    const sort =
      input.sort ?? (await nextSort(tx, 'lore_relations', '1 = 1'));
    await run(
      tx,
      `INSERT INTO lore_relations
         (id, source_item_id, target_item_id, direction, description, note, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, source.id, target.id, input.direction, description, note, sort, ts, ts],
    );
    created = {
      id,
      source_item_id: source.id,
      target_item_id: target.id,
      direction: input.direction,
      description,
      note,
      sort,
      created_at: ts,
      updated_at: ts,
    };
  });
  if (!created) {
    throw new Error('创建关联失败。');
  }
  return created;
}

export async function updateRelation(
  db: DB,
  id: string,
  patch: RelationPatch,
): Promise<LoreRelationRow> {
  let updated: LoreRelationRow | null = null;
  await db.transaction(async tx => {
    const existing = await getRelation(tx, id);
    if (!existing) {
      throw new Error('关联不存在。');
    }
    const sourceItemId = patch.sourceItemId ?? existing.source_item_id;
    const targetItemId = patch.targetItemId ?? existing.target_item_id;
    const direction = patch.direction ?? existing.direction;
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const note = patch.note !== undefined ? patch.note?.trim() || null : existing.note;
    const sort = patch.sort ?? existing.sort;

    if (!isRelationDirection(direction)) {
      throw new Error('无效的关系方向。');
    }
    if (sourceItemId === targetItemId) {
      throw new Error('不能把卡片关联到自己。');
    }
    const source = await requireCard(tx, sourceItemId);
    const target = await requireCard(tx, targetItemId);
    assertSameBook(source, target);
    if (
      await findDuplicateRelation(
        tx,
        { sourceItemId, targetItemId, direction, description },
        id,
      )
    ) {
      throw new Error('已存在相同的关系。');
    }
    const ts = now();
    await run(
      tx,
      `UPDATE lore_relations
          SET source_item_id = ?, target_item_id = ?, direction = ?,
              description = ?, note = ?, sort = ?, updated_at = ?
        WHERE id = ?`,
      [sourceItemId, targetItemId, direction, description, note, sort, ts, id],
    );
    updated = {
      ...existing,
      source_item_id: sourceItemId,
      target_item_id: targetItemId,
      direction,
      description,
      note,
      sort,
      updated_at: ts,
    };
  });
  if (!updated) {
    throw new Error('更新关联失败。');
  }
  return updated;
}

export async function deleteRelation(db: Executor, id: string): Promise<void> {
  await run(db, 'DELETE FROM lore_relations WHERE id = ?', [id]);
}

export async function getRelation(db: Executor, id: string): Promise<LoreRelationRow | null> {
  return queryOne<LoreRelationRow>(db, 'SELECT * FROM lore_relations WHERE id = ?', [id]);
}

export async function listRelationsByItem(
  db: Executor,
  itemId: string,
): Promise<LoreRelationWithPosition[]> {
  const rows = await queryAll<LoreRelationRow & {
    source_title: string;
    target_title: string;
    source_category_id: string;
    target_category_id: string;
    source_category_name: string;
    target_category_name: string;
  }>(
    db,
    `SELECT r.*,
            si.title AS source_title, ti.title AS target_title,
            si.category_id AS source_category_id, ti.category_id AS target_category_id,
            sc.name AS source_category_name, tc.name AS target_category_name
       FROM lore_relations r
       JOIN lore_items si ON si.id = r.source_item_id
       JOIN lore_items ti ON ti.id = r.target_item_id
       JOIN lore_categories sc ON sc.id = si.category_id
       JOIN lore_categories tc ON tc.id = ti.category_id
      WHERE r.source_item_id = ? OR r.target_item_id = ?
      ORDER BY r.sort ASC, r.created_at ASC`,
    [itemId, itemId],
  );
  return rows.map(row => ({
    ...row,
    position: row.source_item_id === itemId ? 'source' : 'target',
  }));
}

export const getItemRelations = listRelationsByItem;

export async function listRelationsByBook(
  db: Executor,
  bookId: string,
): Promise<LoreRelationRow[]> {
  return queryAll<LoreRelationRow>(
    db,
    `SELECT r.*
       FROM lore_relations r
       JOIN lore_items si ON si.id = r.source_item_id
      WHERE si.book_id = ?
      ORDER BY r.sort ASC, r.created_at ASC`,
    [bookId],
  );
}
