/**
 * Preset data shared by the idempotent seed (M0) and the book-creation
 * transaction (M1). Keeping the definitions in one place avoids drift between
 * the global preset rows and the per-book copies.
 *
 * 提示词正文集中在 `./prompts.ts`（方便直接改）；本文件只负责「结构」与
 * 把提示词组装进 SKELETONS / GLOBAL_SCENES / BOOK_SCENES。
 */

import {
  BOOK_IDEA_INSTRUCTIONS,
  CARD_GEN_PROMPT,
  CHARACTER_GEN_PROMPT,
  PLACE_GEN_PROMPT,
  POLISH_PROMPT,
  SKELETON_PROMPTS,
  SUMMARY_PROMPT,
} from './prompts';

export type PresetPlacement = 'lore' | 'outline';
export type PresetView = 'card' | 'document';

export type PresetCategory = {
  /** Stable suffix used to build preset template/scene ids. */
  key: string;
  name: string;
  placement: PresetPlacement;
  view: PresetView;
  relForward: 0 | 1;
  relBoth: 0 | 1;
  relDesc: 0 | 1;
};

export type PresetTemplate = {
  key: string;
  name: string;
  kind: 'skeleton';
  content: string;
};

export type PresetSceneRole = 'polish' | 'summary' | 'card' | 'idea';

/** Scene-level model override (merged over the provider defaults at runtime). */
export type PresetSceneModel = { max_tokens?: number };

export type PresetGlobalScene = {
  key: string;
  name: string;
  role: PresetSceneRole;
  systemPrompt: string;
  /** "前置环境" keys injected into the system prompt at runtime. */
  contexts?: string[];
  /** Scene-level model/parameter overrides (e.g. a larger `max_tokens`). */
  sceneModel?: PresetSceneModel;
};

export type PresetBookScene = {
  key: string;
  name: string;
  role: PresetSceneRole;
  systemPrompt: string;
  contexts?: string[];
  sceneModel?: PresetSceneModel;
};

/** 8 preset categories (PRODUCT §3.1 / TECH §5.2). */
export const PRESET_CATEGORIES: PresetCategory[] = [
  { key: 'work', name: '作品', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'character', name: '人物', placement: 'lore', view: 'card', relForward: 1, relBoth: 1, relDesc: 1 },
  { key: 'place', name: '地点', placement: 'lore', view: 'card', relForward: 0, relBoth: 1, relDesc: 0 },
  { key: 'org', name: '组织', placement: 'lore', view: 'card', relForward: 1, relBoth: 0, relDesc: 1 },
  { key: 'item', name: '物品', placement: 'lore', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'world', name: '世界观', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'outline_overall', name: '总纲', placement: 'outline', view: 'document', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'outline_volume', name: '篇纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'outline_chapter', name: '章纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'event', name: '事件', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
];

/** 8 skeleton templates (TECH §5.2). */
export const SKELETONS: PresetTemplate[] = SKELETON_PROMPTS.map(prompt => ({
  key: prompt.key,
  name: prompt.name,
  kind: 'skeleton',
  content: prompt.content,
}));

const SKELETON_REFS = SKELETONS.map(
  skeleton => `[[t:${presetTemplateId(skeleton.key)}|${skeleton.name}]]`,
).join('、');

/** Default system prompt for the built-in「生成摘要」scene (chapter summary). */
export const SUMMARY_SCENE_PROMPT = SUMMARY_PROMPT;

/** Three global scenes (book_id NULL): polish + book idea + summary. */
export const GLOBAL_SCENES: PresetGlobalScene[] = [
  {
    key: 'polish',
    name: '润色',
    role: 'polish',
    systemPrompt: POLISH_PROMPT,
  },
  {
    key: 'book_idea',
    name: '灵感起书',
    role: 'idea',
    systemPrompt: `${BOOK_IDEA_INSTRUCTIONS}- 卡片正文参考以下骨架结构：${SKELETON_REFS}`,
    // A whole-book blueprint is many long cards; the provider default (2048)
    // truncates it mid-JSON. Give this scene a larger output budget.
    sceneModel: { max_tokens: 16384 },
  },
  {
    key: 'summary',
    name: '生成摘要',
    role: 'summary',
    systemPrompt: SUMMARY_SCENE_PROMPT,
    // Summaries read the current chapter itself; no selection is needed.
    contexts: ['chapter'],
  },
];

/**
 * Compose a card generator prompt from its role body, the fixed category-name
 * rule, and a skeleton reference. Card-body format rules are injected at runtime
 * by `contextBuilder.outputRequirementsForRole` (never stored here).
 */
function cardGenPrompt(
  roleBody: string,
  skeletonKey: string,
  categoryName: string,
): string {
  const skeleton = SKELETONS.find(item => item.key === skeletonKey);
  const blocks = [
    roleBody.trim(),
    `categoryName 固定填「${categoryName}」。`,
  ];
  if (skeleton) {
    blocks.push(`参考 [[t:${presetTemplateId(skeleton.key)}|${skeleton.name}]] 的结构。`);
  }
  return blocks.join('\n');
}

/**
 * 4 per-book card generators copied into a book on creation. The skeleton is
 * referenced inside the prompt (`@`), no template/card binding rows are used.
 */
export const BOOK_SCENES: PresetBookScene[] = [
  {
    key: 'char_gen',
    name: '人物生成',
    role: 'card',
    systemPrompt: cardGenPrompt(CHARACTER_GEN_PROMPT, 'character', '人物'),
    sceneModel: { max_tokens: 4096 },
  },
  {
    key: 'place_gen',
    name: '地点生成',
    role: 'card',
    systemPrompt: cardGenPrompt(PLACE_GEN_PROMPT, 'place', '地点'),
    sceneModel: { max_tokens: 4096 },
  },
  {
    key: 'org_gen',
    name: '组织生成',
    role: 'card',
    systemPrompt: cardGenPrompt(CARD_GEN_PROMPT, 'org', '组织'),
    sceneModel: { max_tokens: 4096 },
  },
  {
    key: 'item_gen',
    name: '物品生成',
    role: 'card',
    systemPrompt: cardGenPrompt(CARD_GEN_PROMPT, 'item', '物品'),
    sceneModel: { max_tokens: 4096 },
  },
];

/**
 * Bump whenever the preset data (categories / templates / global scenes) or the
 * row shapes they rely on change — including any edit to `db/prompts.ts`. On
 * mismatch the app wipes user data and re-seeds so every install converges on
 * the latest structure — no backfill. Keep `ai_configs` (API keys) intact.
 */
export const PRESET_VERSION = 31;

/** Which category key gets which generator scene key (bound at book creation). */
export const CATEGORY_SCENE_MAP: Record<string, string> = {
  character: 'char_gen',
  place: 'place_gen',
  org: 'org_gen',
  item: 'item_gen',
};

/** Deterministic preset ids for the global seed rows. */
export function presetTemplateId(key: string): string {
  return `preset_tpl_${key}`;
}

export function presetSceneId(key: string): string {
  return `preset_scene_${key}`;
}
