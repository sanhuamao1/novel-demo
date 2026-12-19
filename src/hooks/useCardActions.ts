import { useCallback, useMemo } from 'react';
import { getDb } from '../db/db';
import { deleteItemCascade, duplicateItem, renameItemCascade } from '../db/repos/items';
import type { LoreItemRow } from '../db/types';

type CardRef = Pick<LoreItemRow, 'id' | 'book_id' | 'title'>;

/**
 * Rename / duplicate / delete a card with its cascades, reloading the list.
 * Shared by the lore and outline card grids.
 */
export function useCardActions(reload: () => Promise<void> | void) {
  const rename = useCallback(
    async (item: CardRef, title: string): Promise<void> => {
      const db = await getDb();
      await renameItemCascade(db, { id: item.id, newTitle: title });
      await reload();
    },
    [reload],
  );

  const duplicate = useCallback(
    async (item: CardRef) => {
      const db = await getDb();
      await duplicateItem(db, item.id);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(
    async (item: CardRef) => {
      const db = await getDb();
      await deleteItemCascade(db, {
        id: item.id,
        bookId: item.book_id,
      });
      await reload();
    },
    [reload],
  );

  return useMemo(() => ({ rename, duplicate, remove }), [rename, duplicate, remove]);
}
