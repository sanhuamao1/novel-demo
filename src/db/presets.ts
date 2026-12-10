/**
 * Preset data shared by the idempotent seed and the book-creation transaction.
 * Built-in skeletons are seeded with a random `id` and a stable `key`; the seed
 * is idempotent on `key` (see `db/seed.ts`).
 *
 * Scenes/capabilities live in code now (`lib/capabilities.ts`); this file only
 * holds categories + skeleton templates.
 */

import { RULE_TEMPLATES, SKELETON_PROMPTS } from './prompts';
import type { TemplateKind } from './types';
import { CATEGORY } from '../lib/keys';

export type PresetPlacement = 'lore' | 'outline' | 'narrative';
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
  kind: TemplateKind;
  content: string;
};

/** Preset categories: 9 setting/outline categories + 6 叙事线 (narrative). */
export const PRESET_CATEGORIES: PresetCategory[] = [
  { key: CATEGORY.work, name: '作品', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.character, name: '人物', placement: 'lore', view: 'card', relForward: 1, relBoth: 1, relOwn: 0, relDesc: 1 },
  { key: CATEGORY.place, name: '地点', placement: 'lore', view: 'card', relForward: 0, relBoth: 1, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.org, name: '组织', placement: 'lore', view: 'card', relForward: 1, relBoth: 0, relOwn: 1, relDesc: 1 },
  { key: CATEGORY.item, name: '物品', placement: 'lore', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.world, name: '世界观', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.outline_overall, name: '总纲', placement: 'outline', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.outline_volume, name: '篇纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.event, name: '事件', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.narrative_goal, name: '目标线', placement: 'narrative', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.narrative_relation, name: '关系线', placement: 'narrative', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.narrative_growth, name: '成长线', placement: 'narrative', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.narrative_suspense, name: '悬疑线', placement: 'narrative', view: 'card', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.narrative_world, name: '世界线', placement: 'narrative', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
  { key: CATEGORY.narrative_theme, name: '主题线', placement: 'narrative', view: 'document', relForward: 0, relBoth: 0, relOwn: 0, relDesc: 0 },
];

/** 15 skeleton templates + 1 rule template, identified by `key`. */
export const SKELETONS: PresetTemplate[] = [
  ...SKELETON_PROMPTS.map(prompt => ({
    key: prompt.key,
    name: prompt.name,
    kind: 'skeleton' as const,
    content: prompt.content,
  })),
  ...RULE_TEMPLATES.map(prompt => ({
    key: prompt.key,
    name: prompt.name,
    kind: 'rule' as const,
    content: prompt.content,
  })),
];

const PRESET_CATEGORY_BY_KEY = new Map(PRESET_CATEGORIES.map(category => [category.key, category]));

export function getPresetCategory(key: string): PresetCategory | null {
  return PRESET_CATEGORY_BY_KEY.get(key) ?? null;
}

/**
 * Bump whenever the preset data (categories / skeletons) or the row shapes they
 * rely on change — including any edit to `db/prompts.ts`. On mismatch the app
 * wipes user data and re-seeds (AI configs / API keys are kept).
 */
export const PRESET_VERSION = 61;
