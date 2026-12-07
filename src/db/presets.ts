/**
 * Preset data shared by the idempotent seed and the book-creation transaction.
 * Built-in skeletons are seeded with a random `id` and a stable `key`; the seed
 * is idempotent on `key` (see `db/seed.ts`).
 *
 * Scenes/capabilities live in code now (`lib/capabilities.ts`); this file only
 * holds categories + skeleton templates.
 */

import { SKELETON_PROMPTS } from './prompts';
import { CATEGORY } from '../lib/keys';

export type PresetPlacement = 'lore' | 'outline';
export type PresetView = 'card' | 'document';

export type PresetCategory = {
  /** Stable semantic key (`lore_categories.key`). */
  key: string;
  name: string;
  placement: PresetPlacement;
  view: PresetView;
  relForward: 0 | 1;
  relBoth: 0 | 1;
  relOwn: 0 | 1;
  relDesc: 0 | 1;
};

export type PresetTemplate = {
  /** Stable semantic key (`md_templates.key`). */
  key: string;
  name: string;
  kind: 'skeleton';
  content: string;
};

/** 10 preset categories. */
export const PRESET_CATEGORIES: PresetCategory[] = [
  { key: CATEGORY.work, name: '作品', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.character, name: '人物', placement: 'lore', view: 'card', relForward: 1, relBoth: 1, relOwn: 0, relDesc: 1 },
  { key: CATEGORY.place, name: '地点', placement: 'lore', view: 'card', relForward: 0, relBoth: 1, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.org, name: '组织', placement: 'lore', view: 'card', relForward: 1, relBoth: 0, relOwn: 1, relDesc: 1 },
  { key: CATEGORY.item, name: '物品', placement: 'lore', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.world, name: '世界观', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.outline_overall, name: '总纲', placement: 'outline', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.outline_volume, name: '篇纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.outline_chapter, name: '章纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.event, name: '事件', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
];

/** 10 skeleton templates, identified by `key`. */
export const SKELETONS: PresetTemplate[] = SKELETON_PROMPTS.map(prompt => ({
  key: prompt.key,
  name: prompt.name,
  kind: 'skeleton',
  content: prompt.content,
}));

const PRESET_CATEGORY_BY_KEY = new Map(PRESET_CATEGORIES.map(category => [category.key, category]));

export function getPresetCategory(key: string): PresetCategory | null {
  return PRESET_CATEGORY_BY_KEY.get(key) ?? null;
}

/** Which category key gets which default generator capability. */
export const CATEGORY_CAPABILITY_MAP: Record<string, string> = {
  [CATEGORY.character]: CATEGORY.character,
  [CATEGORY.place]: CATEGORY.place,
  [CATEGORY.org]: CATEGORY.org,
  [CATEGORY.item]: CATEGORY.item,
};

/**
 * Bump whenever the preset data (categories / skeletons) or the row shapes they
 * rely on change — including any edit to `db/prompts.ts`. On mismatch the app
 * wipes user data and re-seeds (AI configs / API keys are kept).
 */
export const PRESET_VERSION = 42;
