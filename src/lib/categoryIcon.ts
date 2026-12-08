
import { CATEGORY } from './keys';


/**
 * Fallback icon key per preset category, keyed by category key. Keys map to
 * the line icons rendered by `components/CategoryIcon` (no emoji).
 */
export const DEFAULT_CATEGORY_ICONS: Record<string, string> = {
  [CATEGORY.work]: 'book',
  [CATEGORY.character]: 'user',
  [CATEGORY.place]: 'map',
  [CATEGORY.org]: 'landmark',
  [CATEGORY.item]: 'sword',
  [CATEGORY.world]: 'globe',
  [CATEGORY.outline_overall]: 'list',
  [CATEGORY.outline_volume]: 'tree',
  [CATEGORY.outline_chapter]: 'file',
  [CATEGORY.event]: 'zap',
  [CATEGORY.narrative_goal]: 'star',
  [CATEGORY.narrative_relation]: 'users',
  [CATEGORY.narrative_growth]: 'flame',
  [CATEGORY.narrative_suspense]: 'key',
  [CATEGORY.narrative_world]: 'globe',
  [CATEGORY.narrative_theme]: 'gem',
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