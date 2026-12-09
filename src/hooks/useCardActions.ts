import { useCallback } from 'react';
import { useToast } from '../components/Toast';
import { getDb } from '../db/db';
import {
  deleteItemCascade,
  duplicateItem,
  renameItemCascade,
  type CascadeCounts,
} from '../db/repos/items';
import type { LoreItemRow } from '../db/types';

type CardRef = Pick<LoreItemRow, 'id' | 'book_id' | 'title'>;

/**
 * Rename / duplicate / delete a card with its cascades, reloading the list and
 * reporting cascade counts. Shared by the lore and outline card grids.
 */
export function useCardActions(reload: () => Promise<void> | void) {
  const toast = useToast();

  const rename = useCallback(
    async (item: CardRef, title: string): Promise<CascadeCounts> => {
      const db = await getDb();
      const result = await renameItemCascade(db, {
        id: item.id,
        bookId: item.book_id,
        oldTitle: item.title,
        newTitle: title,
      });
      await reload();
      if (result.refCount > 0 || result.relationCount > 0) {
        toast.success(
          `引用 ${result.refCount} 处，关系 ${result.relationCount} 处已同步新名称。`,
        );
      }
      return result;
    },
    [reload, toast],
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
      const result = await deleteItemCascade(db, {
        id: item.id,
        bookId: item.book_id,
      });
      await reload();
      if (result.affected > 0) {
        toast.success(`已删除，${result.affected} 处引用已转为纯文本名称。`);
      }
    },
    [reload, toast],
  );

  return { rename, duplicate, remove };
}
