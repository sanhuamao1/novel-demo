/**
 * Preset data shared by the idempotent seed (M0) and the book-creation
 * transaction (M1). Keeping the definitions in one place avoids drift between
 * the global preset rows and the per-book copies.
 */

export type PresetPlacement = 'lore' | 'outline' | 'event';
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
  kind: 'skeleton' | 'prompt' | 'output';
  content: string;
};

export type PresetGlobalScene = {
  key: string;
  name: string;
  type: 'menu' | 'card_gen' | 'book_idea' | 'summary' | 'chat';
  /** `builtin_key` of the bound `kind='output'` template; null = none. */
  outputTemplateKey: string | null;
  systemPrompt: string;
};

export type PresetBookScene = {
  key: string;
  name: string;
  type: 'menu' | 'card_gen' | 'summary';
  /** `builtin_key` of the bound `kind='output'` template; null = none. */
  outputTemplateKey: string | null;
  systemPrompt: string;
};

/** 8 preset categories (PRODUCT §3.1 / TECH §5.2). */
export const PRESET_CATEGORIES: PresetCategory[] = [
  { key: 'work', name: '作品', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'character', name: '人物', placement: 'lore', view: 'card', relForward: 1, relBoth: 1, relDesc: 1 },
  { key: 'place', name: '地点', placement: 'lore', view: 'card', relForward: 0, relBoth: 1, relDesc: 0 },
  { key: 'org', name: '组织', placement: 'lore', view: 'card', relForward: 1, relBoth: 0, relDesc: 1 },
  { key: 'item', name: '物品', placement: 'lore', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'world', name: '世界观', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'outline', name: '大纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
  { key: 'event', name: '事件', placement: 'event', view: 'card', relForward: 0, relBoth: 0, relDesc: 0 },
];

/** 9 skeleton templates (TECH §5.2). */
export const SKELETONS: PresetTemplate[] = [
  {
    key: 'character',
    name: '人物',
    kind: 'skeleton',
    content: '## 基础\n- 身份：\n- 年龄：\n- 别名：\n\n## 外貌\n\n## 性格\n\n## 背景\n\n## 目标\n\n## 故事\n',
  },
  {
    key: 'place',
    name: '地点',
    kind: 'skeleton',
    content: '## 概览\n\n## 风物\n\n## 势力\n',
  },
  {
    key: 'org',
    name: '组织',
    kind: 'skeleton',
    content: '## 概览\n\n## 结构\n\n## 成员\n\n## 目标\n',
  },
  {
    key: 'item',
    name: '物品',
    kind: 'skeleton',
    content: '## 概览\n\n## 来历\n\n## 作用\n',
  },
  {
    key: 'world',
    name: '世界观',
    kind: 'skeleton',
    content: '## 规则\n\n## 历史\n\n## 地理\n',
  },
  {
    key: 'work',
    name: '作品',
    kind: 'skeleton',
    content: '## 一句话\n\n## 简介\n\n## 主题\n\n## 基调\n\n## 参考\n',
  },
  {
    key: 'outline',
    name: '大纲',
    kind: 'skeleton',
    content: '## 所属\n\n## 梗概\n\n## 关键节点\n',
  },
  {
    key: 'event',
    name: '事件',
    kind: 'skeleton',
    content: '## 时间\n\n## 发生\n\n## 影响\n',
  },
  {
    key: 'generic',
    name: '通用',
    kind: 'skeleton',
    content: '## 概述\n\n- 要点：\n',
  },
];

/** 4 prompt fragments (TECH §5.2). */
export const PROMPT_FRAGMENTS: PresetTemplate[] = [
  {
    key: 'prompt_by_template',
    name: '按模板生成卡片',
    kind: 'prompt',
    content: '请严格按照「## 关联内容」中给出的结构生成卡片正文，不增删小节。',
  },
  {
    key: 'prompt_body_only',
    name: '只输出正文',
    kind: 'prompt',
    content: '只输出最终结果，不要任何解释、前言或后记。',
  },
  {
    key: 'prompt_consistent',
    name: '与既有设定一致',
    kind: 'prompt',
    content: '保持与下方已提供设定卡片的名称、关系、口吻一致，不得自相矛盾。',
  },
  {
    key: 'prompt_multi',
    name: '一次多张',
    kind: 'prompt',
    content: '根据用户方向判断需要生成几张卡片，可以一次返回多张。',
  },
];

/** 2 output-requirement templates (M7.5): `kind='output'`. */
export const OUTPUT_TEMPLATES: PresetTemplate[] = [
  {
    key: 'output_cards',
    name: '卡片',
    kind: 'output',
    content:
      '只输出一个 JSON 对象，不要任何解释、Markdown 代码块标记或额外文字。结构：\n' +
      '{"items":[{"categoryName":"<分类名称>","title":"<标题>","contentMd":"<Markdown 正文>"}]}\n' +
      '可返回一张或多张卡片。规则：\n' +
      '- categoryName 必须填分类名称本身（如 人物、地点、作品、世界观、大纲、事件），不要填英文 key 或数据库 id。\n' +
      '- title 只写名称本身（如 《破局》、现代金融都市），不要带「作品卡片：」「人物卡片：」等分类前缀，也不要加句末句号。\n' +
      '- 每张卡片的正文严格遵循「## 关联内容」中给出的结构。\n' +
      '正文格式：列表项之间不要空行（不要写成“松散列表”），列表项紧挨着写；小节标题与正文之间保留一个空行。',
  },
  {
    key: 'output_text',
    name: '纯文本',
    kind: 'output',
    content: '只输出正文，不要任何解释或前后缀。',
  },
];

const SKELETON_REFS = SKELETONS.map(
  skeleton => `[[t:${presetTemplateId(skeleton.key)}|${skeleton.name}]]`,
).join('、');

/** Default system prompt for the built-in「生成摘要」scene (chapter summary). */
export const SUMMARY_SCENE_PROMPT =
  '你是小说编辑，用 1–2 句话概括本章关键情节与人物状态，只输出摘要正文。';

/** Three global scenes (book_id NULL): polish (menu) + book idea + summary. */
export const GLOBAL_SCENES: PresetGlobalScene[] = [
  {
    key: 'polish',
    name: '润色',
    type: 'menu',
    outputTemplateKey: 'output_text',
    systemPrompt: '你是小说润色助手，在不改变原意的前提下润色文字，只输出润色后的正文。',
  },
  {
    key: 'book_idea',
    name: '灵感起书',
    type: 'book_idea',
    outputTemplateKey: 'output_cards',
    systemPrompt:
      '你是网文创作助手。请通过多轮问答了解题材、主角、冲突、基调与篇幅，' +
      '然后为整本书生成跨分类的卡片集（作品、世界观、人物、地点、组织、物品、大纲、事件）。' +
      `\n各分类卡片正文参考以下骨架：${SKELETON_REFS}`,
  },
  {
    key: 'summary',
    name: '生成摘要',
    type: 'summary',
    outputTemplateKey: 'output_text',
    systemPrompt: SUMMARY_SCENE_PROMPT,
  },
];

const CARD_GEN_PROMPT = '请严格按提供的模板生成卡片，正文只含模板小节，不增删。';

function cardGenPrompt(skeletonKey: string, categoryName: string): string {
  const skeleton = SKELETONS.find(item => item.key === skeletonKey);
  const nameRule = `categoryName 固定填「${categoryName}」。`;
  if (!skeleton) {
    return `${CARD_GEN_PROMPT}${nameRule}`;
  }
  return `${CARD_GEN_PROMPT}${nameRule}\n参考 [[t:${presetTemplateId(skeleton.key)}|${skeleton.name}]] 的结构。`;
}

/**
 * 4 per-book card generators copied into a book on creation. The skeleton is
 * referenced inside the prompt (`@`), no template/card binding rows are used.
 */
export const BOOK_SCENES: PresetBookScene[] = [
  {
    key: 'char_gen',
    name: '人物生成',
    type: 'card_gen',
    outputTemplateKey: 'output_cards',
    systemPrompt: cardGenPrompt('character', '人物'),
  },
  {
    key: 'place_gen',
    name: '地点生成',
    type: 'card_gen',
    outputTemplateKey: 'output_cards',
    systemPrompt: cardGenPrompt('place', '地点'),
  },
  {
    key: 'org_gen',
    name: '组织生成',
    type: 'card_gen',
    outputTemplateKey: 'output_cards',
    systemPrompt: cardGenPrompt('org', '组织'),
  },
  {
    key: 'item_gen',
    name: '物品生成',
    type: 'card_gen',
    outputTemplateKey: 'output_cards',
    systemPrompt: cardGenPrompt('item', '物品'),
  },
];

/**
 * Bump whenever the preset data (categories / templates / global scenes) or the
 * row shapes they rely on change. On mismatch the app wipes user data and
 * re-seeds so every install converges on the latest structure — no backfill.
 * Keep `ai_configs` (API keys) intact.
 */
export const PRESET_VERSION = 6;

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

export function presetPromptId(key: string): string {
  return `preset_prompt_${key}`;
}

export function presetSceneId(key: string): string {
  return `preset_scene_${key}`;
}
