import type { DB } from '@op-engineering/op-sqlite';
import { listCategories } from '../db/repos/categories';
import {
  createItem,
  getDocumentItem,
  getItem,
  listByCategory,
  saveItem,
} from '../db/repos/items';
import type { ParsedCard } from './cards';

/** Minimal category shape needed to resolve a card's destination. */
export type CategoryLite = {
  id: string;
  name: string;
  icon: string | null;
};

export type ConflictPolicy = 'overwrite' | 'copy' | 'skip';

export type AdoptItem = {
  /** Resolved real category id (never a display name). */
  categoryId: string;
  title: string;
  contentMd: string;
  /** Only consulted when the target category already has a card with this title. */
  policy?: ConflictPolicy;
  /**
   * Card id to update in place. The caller must have validated it belongs to the
   * session's associations; an unknown id falls back to create.
   */
  id?: string;
};

export type AdoptResult = {
  created: number;
  overwritten: number;
  skipped: number;
};

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Resolve a card's destination category **by name only** (the generator scene
 * no longer carries a target category — same model as「灵感起书」):
 *   1. the reply's `categoryName` matches a category `name`
 *   2. `null` — the UI then offers a manual category picker (this time only)
 *
 * `categoryName` is what the model writes (e.g.「人物」), never a real id, so a
 * name match is the whole translation step.
 */
export function resolveCardCategory(
  card: Pick<ParsedCard, 'categoryName'>,
  categories: CategoryLite[],
): string | null {
  const key = normalize(card.categoryName ?? '');
  if (key) {
    const byName = categories.find(category => normalize(category.name) === key);
    if (byName) {
      return byName.id;
    }
  }
  return null;
}

/** `标题 副本`, `标题 副本 2`, … until the title is free inside the category. */
export function nextCopyTitle(base: string, existing: Set<string>): string {
  const title = base.trim() || '未命名';
  if (!existing.has(title)) {
    return title;
  }
  let candidate = `${title} 副本`;
  let index = 2;
  while (existing.has(candidate)) {
    candidate = `${title} 副本 ${index}`;
    index += 1;
  }
  return candidate;
}

function titleSet(rows: { title: string }[]): Set<string> {
  return new Set(rows.map(row => row.title.trim()));
}

/**
 * Write the selected cards into their categories. Duplicates are resolved by
 * the caller's per-item policy; document categories are always overwritten
 * (a document category only ever holds a single card).
 */
export async function adoptCards(
  db: DB,
  input: { bookId: string; items: AdoptItem[] },
): Promise<AdoptResult> {
  const result: AdoptResult = { created: 0, overwritten: 0, skipped: 0 };
  if (input.items.length === 0) {
    return result;
  }

  const categories = await listCategories(db, input.bookId);
  const categoryById = new Map(categories.map(category => [category.id, category]));

  for (const item of input.items) {
    const category = categoryById.get(item.categoryId);
    const title = item.title.trim() || '未命名';
    const contentMd = item.contentMd.trim();

    if (!contentMd) {
      result.skipped += 1;
      continue;
    }

    // Update an existing card in place when a validated id is supplied.
    if (item.id) {
      const existing = await getItem(db, item.id);
      if (existing && existing.book_id === input.bookId) {
        await saveItem(db, { id: item.id, title, contentMd });
        result.overwritten += 1;
        continue;
      }
      // Unknown / foreign id: fall through and treat as a new card.
    }

    if (!category) {
      result.skipped += 1;
      continue;
    }

    if (category.view === 'document') {
      const existing = await getDocumentItem(db, category.id);
      if (existing) {
        await saveItem(db, { id: existing.id, title, contentMd });
        result.overwritten += 1;
      } else {
        await createItem(db, {
          bookId: category.book_id ?? input.bookId,
          categoryId: category.id,
          title,
          content: contentMd,
        });
        result.created += 1;
      }
      continue;
    }

    const rows = await listByCategory(db, category.id);
    const existingTitles = titleSet(rows);
    const duplicate = rows.find(row => row.title.trim() === title) ?? null;

    if (!duplicate) {
      const finalTitle = nextCopyTitle(title, existingTitles);
      await createItem(db, {
        bookId: category.book_id ?? input.bookId,
        categoryId: category.id,
        title: finalTitle,
        content: contentMd,
      });
      result.created += 1;
      continue;
    }

    if (item.policy === 'skip') {
      result.skipped += 1;
      continue;
    }

    if (item.policy === 'overwrite') {
      await saveItem(db, { id: duplicate.id, title, contentMd });
      result.overwritten += 1;
      continue;
    }

    const finalTitle = nextCopyTitle(title, existingTitles);
    await createItem(db, {
      bookId: category.book_id ?? input.bookId,
      categoryId: category.id,
      title: finalTitle,
      content: contentMd,
    });
    result.created += 1;
  }

  return result;
}
