import type { DB } from '@op-engineering/op-sqlite';

type PresetCategory = {
  id: string;
  name: string;
  placement: 'lore' | 'outline' | 'event';
  view: 'card' | 'document';
  relForward: 0 | 1;
  relBoth: 0 | 1;
  relDesc: 0 | 1;
  builtinKey: string;
};

type PresetTemplate = {
  id: string;
  name: string;
  kind: 'skeleton' | 'prompt';
  builtinKey: string;
  content: string;
};

/**
 * 8 preset categories (PRODUCT §3.1). Global templates: `book_id IS NULL`,
 * `scene_id IS NULL` — scenes are bound when a book is created (M1).
 */
const PRESET_CATEGORIES: PresetCategory[] = [
  { id: 'preset_cat_work', name: '作品', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relDesc: 0, builtinKey: 'work' },
  { id: 'preset_cat_character', name: '人物', placement: 'lore', view: 'card', relForward: 1, relBoth: 1, relDesc: 1, builtinKey: 'character' },
  { id: 'preset_cat_place', name: '地点', placement: 'lore', view: 'card', relForward: 0, relBoth: 1, relDesc: 0, builtinKey: 'place' },
  { id: 'preset_cat_org', name: '组织', placement: 'lore', view: 'card', relForward: 1, relBoth: 0, relDesc: 1, builtinKey: 'org' },
  { id: 'preset_cat_item', name: '物品', placement: 'lore', view: 'card', relForward: 0, relBoth: 0, relDesc: 0, builtinKey: 'item' },
  { id: 'preset_cat_world', name: '世界观', placement: 'lore', view: 'document', relForward: 0, relBoth: 0, relDesc: 0, builtinKey: 'world' },
  { id: 'preset_cat_outline', name: '大纲', placement: 'outline', view: 'card', relForward: 0, relBoth: 0, relDesc: 0, builtinKey: 'outline' },
  { id: 'preset_cat_event', name: '事件', placement: 'event', view: 'card', relForward: 0, relBoth: 0, relDesc: 0, builtinKey: 'event' },
];

/** 9 skeleton templates (TECH §5.2). */
const SKELETONS: PresetTemplate[] = [
  {
    id: 'preset_tpl_character',
    name: '人物',
    kind: 'skeleton',
    builtinKey: 'character',
    content: '## 基础\n- 身份：\n- 年龄：\n- 别名：\n\n## 外貌\n\n## 性格\n\n## 背景\n\n## 目标\n\n## 故事\n',
  },
  {
    id: 'preset_tpl_place',
    name: '地点',
    kind: 'skeleton',
    builtinKey: 'place',
    content: '## 概览\n\n## 风物\n\n## 势力\n',
  },
  {
    id: 'preset_tpl_org',
    name: '组织',
    kind: 'skeleton',
    builtinKey: 'org',
    content: '## 概览\n\n## 结构\n\n## 成员\n\n## 目标\n',
  },
  {
    id: 'preset_tpl_item',
    name: '物品',
    kind: 'skeleton',
    builtinKey: 'item',
    content: '## 概览\n\n## 来历\n\n## 作用\n',
  },
  {
    id: 'preset_tpl_world',
    name: '世界观',
    kind: 'skeleton',
    builtinKey: 'world',
    content: '## 规则\n\n## 历史\n\n## 地理\n',
  },
  {
    id: 'preset_tpl_work',
    name: '作品',
    kind: 'skeleton',
    builtinKey: 'work',
    content: '## 一句话\n\n## 简介\n\n## 主题\n\n## 基调\n\n## 参考\n',
  },
  {
    id: 'preset_tpl_outline',
    name: '大纲',
    kind: 'skeleton',
    builtinKey: 'outline',
    content: '## 所属\n\n## 梗概\n\n## 关键节点\n',
  },
  {
    id: 'preset_tpl_event',
    name: '事件',
    kind: 'skeleton',
    builtinKey: 'event',
    content: '## 时间\n\n## 发生\n\n## 影响\n',
  },
  {
    id: 'preset_tpl_generic',
    name: '通用',
    kind: 'skeleton',
    builtinKey: 'generic',
    content: '## 概述\n\n- 要点：\n',
  },
];

/** 4 prompt fragments (TECH §5.2). */
const PROMPT_FRAGMENTS: PresetTemplate[] = [
  {
    id: 'preset_prompt_by_template',
    name: '按模板生成卡片',
    kind: 'prompt',
    builtinKey: 'prompt_by_template',
    content: '请严格按照下方「## 模板」的结构生成卡片正文，不增删小节。',
  },
  {
    id: 'preset_prompt_body_only',
    name: '只输出正文',
    kind: 'prompt',
    builtinKey: 'prompt_body_only',
    content: '只输出最终结果，不要任何解释、前言或后记。',
  },
  {
    id: 'preset_prompt_consistent',
    name: '与既有设定一致',
    kind: 'prompt',
    builtinKey: 'prompt_consistent',
    content: '保持与下方已提供设定卡片的名称、关系、口吻一致，不得自相矛盾。',
  },
  {
    id: 'preset_prompt_multi',
    name: '一次多张',
    kind: 'prompt',
    builtinKey: 'prompt_multi',
    content: '根据用户方向判断需要生成几张卡片，可以一次返回多张。',
  },
];

/** Global scene (book_id NULL). M1 copies the 5 per-book scenes. */
const GLOBAL_SCENES = [
  {
    id: 'preset_scene_book_idea',
    name: '灵感起书',
    type: 'book_idea',
    outputKind: 'cards',
    builtinKey: 'book_idea',
    systemPrompt:
      '你是网文创作助手。请通过多轮问答了解题材、主角、冲突、基调与篇幅，' +
      '然后为整本书生成跨分类的卡片集（作品、世界观、人物、地点、组织、物品、大纲、事件）。',
  },
];

/**
 * Idempotent seed: fixed preset ids + `INSERT OR IGNORE`, so re-running on
 * every boot never duplicates rows.
 */
export async function seed(db: DB): Promise<void> {
  const now = Date.now();

  for (let i = 0; i < PRESET_CATEGORIES.length; i++) {
    const c = PRESET_CATEGORIES[i];
    await db.execute(
      `INSERT OR IGNORE INTO lore_categories
        (id, book_id, name, icon, placement, view, enable_relation,
         rel_forward, rel_both, rel_desc, relations_text, graph_layout_json,
         scene_id, is_preset, builtin_key, sort, created_at, updated_at)
       VALUES (?, NULL, ?, '', ?, ?, 0, ?, ?, ?, '', '{}', NULL, 1, ?, ?, ?, ?)`,
      [
        c.id,
        c.name,
        c.placement,
        c.view,
        c.relForward,
        c.relBoth,
        c.relDesc,
        c.builtinKey,
        i,
        now,
        now,
      ],
    );
  }

  const templates = [...SKELETONS, ...PROMPT_FRAGMENTS];
  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    await db.execute(
      `INSERT OR IGNORE INTO md_templates
        (id, name, kind, content, is_preset, builtin_key, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [t.id, t.name, t.kind, t.content, t.builtinKey, i, now, now],
    );
  }

  for (let i = 0; i < GLOBAL_SCENES.length; i++) {
    const s = GLOBAL_SCENES[i];
    await db.execute(
      `INSERT OR IGNORE INTO scenes
        (id, book_id, name, icon, type, output_kind, system_prompt, switches,
         ai_config_id, is_builtin, builtin_key, sort, created_at, updated_at)
       VALUES (?, NULL, ?, '', ?, ?, ?, '{}', NULL, 1, ?, ?, ?, ?)`,
      [s.id, s.name, s.type, s.outputKind, s.systemPrompt, s.builtinKey, i, now, now],
    );
  }
}

export const SEED_EXPECTED = {
  categories: PRESET_CATEGORIES.length,
  skeletons: SKELETONS.length,
  prompts: PROMPT_FRAGMENTS.length,
  scenes: GLOBAL_SCENES.length,
};
