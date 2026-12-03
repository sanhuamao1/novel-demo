

/**
 * Fallback icon key per preset category, keyed by category key. Keys map to
 * the line icons rendered by `components/CategoryIcon` (no emoji).
 */
export const DEFAULT_CATEGORY_ICONS: Record<string, string> = {
  work: 'book',
  character: 'user',
  place: 'map',
  org: 'landmark',
  item: 'sword',
  world: 'globe',
  outline_overall: 'list',
  outline_volume: 'tree',
  outline_chapter: 'file',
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

/** Resolve a category's icon key; no icon → generic file. */
export function iconFor(category: { icon: string | null }): string {
  return category.icon || 'file';
}