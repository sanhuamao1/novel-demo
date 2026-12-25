import type { DB } from '@op-engineering/op-sqlite';
import { listCategories } from '../db/repos/categories';
import {
  createItem,
  getDocumentItem,
  getItem,
  listByCategory,
  saveItemIn,
} from '../db/repos/items';
import { PRESET_CATEGORIES } from '../db/presets';
import type { ParsedCard } from './cards';
import { splitCardModule } from './cardModule';
import { DEFAULT_CATEGORY_ICONS, iconFor } from './categoryIcon';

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
  initialState?: string;
  /** Only consulted when the target category already has a card with this title. */
  policy?: ConflictPolicy;
  /**
   * Card id to update in place, or a pre-generated id for a new card. An id
   * already used outside this book/category falls back to a fresh id.
   */
  id?: string;
};

export type AdoptedCard = {
  id: string;
  categoryId: string;
  title: string;
};

export type AdoptResult = {
  created: number;
  overwritten: number;
  skipped: number;
  /** Cards actually written by this call (used to attach them to the session). */
  items: AdoptedCard[];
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

/**
 * Resolve how a draft card should be presented/adopted: its destination
 * category and whether it targets an existing card. A card is an update when it
 * carries an id that belongs to this book and whose real category matches the
 * draft's category — the same rule `adoptCards` uses to overwrite in place.
 */
export function resolveCardDraft(
  card: ParsedCard,
  categories: CategoryLite[],
  cardCategoryIdById?: Map<string, string>,
): { categoryId: string | null; isUpdate: boolean } {
  const categoryId = resolveCardCategory(card, categories);
  const isUpdate =
    !!card.id &&
    !!categoryId &&
    cardCategoryIdById?.get(card.id) === categoryId;
  return { categoryId, isUpdate };
}

/**
 * Resolve the icon key for a card preview row. Matches the live category by name
 * first (so per-book renames/icon overrides win); when no live category matches
 * — e.g. the global 起书 page has no book/categories yet — falls back to the
 * preset category of the same display name, then to the generic `file` icon.
 */
export function resolveCardIcon(
  card: Pick<ParsedCard, 'categoryName'>,
  categories: CategoryLite[],
): string {
  const categoryId = resolveCardCategory(card, categories);
  if (categoryId) {
    const category = categories.find(item => item.id === categoryId);
    if (category) {
      return iconFor(category);
    }
  }
  const name = normalize(card.categoryName ?? '');
  const preset = PRESET_CATEGORIES.find(item => normalize(item.name) === name);
  return preset ? DEFAULT_CATEGORY_ICONS[preset.key] ?? 'file' : 'file';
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
  const result: AdoptResult = { created: 0, overwritten: 0, skipped: 0, items: [] };
  if (input.items.length === 0) {
    return result;
  }

  const categories = await listCategories(db, input.bookId);
  const categoryById = new Map(categories.map(category => [category.id, category]));

  // All-or-nothing: a mid-list failure leaves no half-adopted cards behind.
  await db.transaction(async tx => {
    for (const item of input.items) {
      const category = categoryById.get(item.categoryId);
      const title = item.title.trim() || '未命名';
      // Drafts can be edited after normalization. Keep internal guides out of storage.
      const contentMd = splitCardModule(item.contentMd).template;

      if (!contentMd) {
        result.skipped += 1;
        continue;
      }

      // Update an existing card in place only when the id belongs to the same
      // category as the draft; a cross-category id falls through to create.
      const existingById = item.id ? await getItem(tx, item.id) : null;
      if (
        item.id &&
        existingById &&
        existingById.book_id === input.bookId &&
        category &&
        existingById.category_id === category.id
      ) {
        await saveItemIn(tx, {
          id: item.id,
          title,
          contentMd,
        });
        result.overwritten += 1;
        result.items.push({ id: item.id, categoryId: category.id, title });
        continue;
      }

      if (!category) {
        result.skipped += 1;
        continue;
      }

      // Unknown id: still a new card. Use the model-supplied id when it is
      // free; a foreign/cross-category id falls back to a fresh random id.
      const createId = item.id && !existingById ? item.id : undefined;

      if (category.view === 'document') {
        const existing = await getDocumentItem(tx, category.id);
        if (existing) {
          await saveItemIn(tx, {
            id: existing.id,
            title,
            contentMd,
          });
          result.overwritten += 1;
          result.items.push({ id: existing.id, categoryId: category.id, title });
        } else {
          const created = await createItem(tx, {
            bookId: category.book_id ?? input.bookId,
            categoryId: category.id,
            title,
            content: contentMd,
            id: createId,
          });
          result.created += 1;
          result.items.push({ id: created.id, categoryId: category.id, title: created.title });
        }
        continue;
      }

      const rows = await listByCategory(tx, category.id);
      const existingTitles = titleSet(rows);
      const duplicate = rows.find(row => row.title.trim() === title) ?? null;

      if (!duplicate) {
        const finalTitle = nextCopyTitle(title, existingTitles);
        const created = await createItem(tx, {
          bookId: category.book_id ?? input.bookId,
          categoryId: category.id,
          title: finalTitle,
          content: contentMd,
          initialState: category.placement === 'narrative' ? item.initialState : undefined,
          id: createId,
        });
        result.created += 1;
        result.items.push({
          id: created.id,
          categoryId: category.id,
          title: created.title,
        });
        continue;
      }

      if (item.policy === 'skip') {
        result.skipped += 1;
        continue;
      }

      if (item.policy === 'overwrite') {
        await saveItemIn(tx, {
          id: duplicate.id,
          title,
          contentMd,
        });
        result.overwritten += 1;
        result.items.push({ id: duplicate.id, categoryId: category.id, title });
        continue;
      }

      const finalTitle = nextCopyTitle(title, existingTitles);
      const created = await createItem(tx, {
        bookId: category.book_id ?? input.bookId,
        categoryId: category.id,
        title: finalTitle,
        content: contentMd,
        initialState: category.placement === 'narrative' ? item.initialState : undefined,
        id: createId,
      });
      result.created += 1;
      result.items.push({ id: created.id, categoryId: category.id, title: created.title });
    }
  });

  return result;
}
