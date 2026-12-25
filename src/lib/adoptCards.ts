import { PRESET_CATEGORIES } from '../db/presets';
import type { ParsedCard } from './cards';
import { DEFAULT_CATEGORY_ICONS, iconFor } from './categoryIcon';

/** Minimal category shape needed to resolve a card's destination. */
export type CategoryLite = {
  id: string;
  name: string;
  icon: string | null;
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
 * draft's category — the rule used to identify an update.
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
