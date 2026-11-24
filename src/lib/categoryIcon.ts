import type { CategoryRow } from '../db/types';

/**
 * Fallback icon key per preset category, keyed by `builtin_key`. Keys map to
 * the line icons rendered by `components/CategoryIcon` (no emoji).
 */
export const DEFAULT_CATEGORY_ICONS: Record<string, string> = {
  work: 'book',
  character: 'user',
  place: 'map',
  org: 'landmark',
  item: 'sword',
  world: 'globe',
  outline: 'list',
  event: 'zap',
};

/** Palette of icon keys offered by the icon picker in the category editor. */
export const CATEGORY_ICON_CHOICES: string[] = [
  'book',
  'user',
  'users',
  'sword',
  'shield',
  'landmark',
  'map',
  'globe',
  'tree',
  'flame',
  'zap',
  'gem',
  'star',
  'moon',
  'key',
  'file',
  'list',
];

/** Resolve a category's icon key, falling back by preset key then generic. */
export function iconFor(category: Pick<CategoryRow, 'icon' | 'builtin_key'>): string {
  if (category.icon) {
    return category.icon;
  }
  if (category.builtin_key && DEFAULT_CATEGORY_ICONS[category.builtin_key]) {
    return DEFAULT_CATEGORY_ICONS[category.builtin_key];
  }
  return 'file';
}
