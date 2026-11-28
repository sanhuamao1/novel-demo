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
  group: 'menu' | 'card' | 'idea';
  runMode: 'polish' | 'summary' | 'cards';
  /** Preset key of the bound `kind='output'` template (see `presetTemplateId`); null = none. */
  outputTemplateKey: string | null;
  systemPrompt: string;
};

export type PresetBookScene = {
  key: string;
  name: string;
  group: 'menu' | 'card' | 'idea';
  runMode: 'polish' | 'summary' | 'cards';
  /** Preset key of the bound `kind='output'` template (see `presetTemplateId`); null = none. */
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
    content:
      '## 一、角色卡封面\n' +
      '- 角色名称：\n' +
      '- 别名：\n' +
      '- 角色类型：□ 主角　□ 配角　□ 反派\n' +
      '- 性别：□ 男　□ 女\n' +
      '- 核心矛盾：\n' +
      '- 情感表达：□ 成熟克制　□ 笨拙　□ 热烈　□ 压抑　□ 回避\n' +
      '\n## 二、基础信息\n' +
      '- 年龄：\n' +
      '- 外貌描述：\n' +
      '- 身份：\n' +
      '- 物件：\n' +
      '- 表层目标：\n' +
      '- 深层需求：\n' +
      '- 能力：\n' +
      '  - \n' +
      '\n## 三、人格类型\n' +
      '- MBTI 类型：\n' +
      '- 四维倾向：\n' +
      '  - 能量来源：□ E 外向　□ I 内向\n' +
      '  - 信息获取：□ S 实感　□ N 直觉\n' +
      '  - 决策方式：□ T 思考　□ F 情感\n' +
      '  - 行动节奏：□ J 判断　□ P 知觉\n' +
      '- 核心关键词（参考勾选或改写，5–7 个）：\n' +
      '  - 认知类：□ 先画地图再走路　□ 把情绪翻译成问题　□ 对低效零容忍　□ 相信数据胜过相信人　□ 总在寻找隐藏规律\n' +
      '  - 决策类：□ 用逻辑压制情绪　□ 先保护人再讲道理　□ 原则优先于关系　□ 关系优先于对错　□ 不做没把握的决定\n' +
      '  - 行动类：□ 计划被打乱会烦躁　□ 危机时反而更冷静　□ 先消失再带方案回来　□ 压力下变得尖锐　□ 用幽默转移严肃\n' +
      '- 典型压力源：\n' +
      '- 压力下的行为变化：\n' +
      '- 该人格在本角色身上的说明（一句话）：\n' +
      '\n## 四、角色原型\n' +
      '### 4.1 叙事功能原型（最多选 3 项）\n' +
      '- □ 英雄：故事核心推动者，为达成目标直面终极挑战，并愿意为集体利益做出关键牺牲。\n' +
      '- □ 导师：向英雄提供智慧、装备、训练或精神指引的引导者，通常在前期登场，后期退场或升华。\n' +
      '- □ 信使：带来外部消息、发布冒险召唤、打破主角平静日常的角色。\n' +
      '- □ 变形者：立场、忠诚度或真实身份模糊不定的角色，制造悬念、怀疑与戏剧翻转。\n' +
      '- □ 阴影：与英雄核心价值观或目标直接对立的终极反派。\n' +
      '- □ 伙伴：英雄的同行者，提供情感支持、战力互补或功能辅助。\n' +
      '- □ 骗徒：以狡黠、幽默或非正当手段搅动局势的角色，常打破常规逻辑。\n' +
      '- □ 边界守卫：把守每一道关卡的测试者，负责筛选英雄资格。\n' +
      '### 4.2 内在动机原型（最多选 3 项）\n' +
      '- □ 天真者：追求安全与简单，赤子之心，相信世界本善。\n' +
      '- □ 孤儿：追求归属与连接，学会在残酷现实中依靠同伴。\n' +
      '- □ 战士：追求胜利与征服，勇猛与纪律，以钢铁意志击溃障碍。\n' +
      '- □ 照顾者：追求奉献与保护，利他母性，以滋养他人为最高价值。\n' +
      '- □ 探索者：追求自由与真理，不安于现状，抗拒被困。\n' +
      '- □ 爱人：追求亲密与激情，强烈的感官与情感连接。\n' +
      '- □ 叛逆者：追求颠覆与变革，对旧秩序的愤怒，以打破枷锁为使命。\n' +
      '- □ 创造者：追求创新与自我表达，将内心幻景具象化。\n' +
      '- □ 愚者：追求快乐与趣味，用幽默解构严肃，活在当下。\n' +
      '- □ 统治者：追求秩序与控制，责任与力量，渴望建立稳固的体系。\n' +
      '- □ 魔术师：追求转化与洞察，掌握深层规律，将愿景转化为现实。\n' +
      '- □ 贤者：追求真理与智慧，无尽的好奇心，以认知世界为乐。\n' +
      '\n## 五、成长与经历\n' +
      '### 5.1 成长弧光\n' +
      '| 缺陷 | 表现 | 成长方向 |\n' +
      '|---|---|---|\n' +
      '|  |  |  |\n' +
      '|  |  |  |\n' +
      '### 5.2 人物经历\n' +
      '- \n' +
      '- \n',
  },
  {
    key: 'place',
    name: '地点',
    kind: 'skeleton',
    content:
      '- 地点名称：\n' +
      '- 地点类型（可多选）：\n' +
      '  - □ 安全据点：提供休息、医疗、补给、情报交换，适合推进人际关系与承接委托。场景：安全屋、医院病房、社区庇护所、旅馆房间。\n' +
      '  - □ 交通枢纽：连接不同区域的必经节点，决定移动路线，汇聚各方消息，可能遇到意外同行者或追击者。场景：火车站、长途汽车站、码头渡口、高速服务区、地铁换乘站。\n' +
      '  - □ 高危地带：存在物理或法律风险，进入需承担后果，通常藏有必须清除的障碍或关键线索。场景：废弃化工厂、坍塌矿洞、未爆弹区、滑坡路段、帮派旧楼。\n' +
      '  - □ 资源产地：获取材料、零件、食物或资金，支撑装备维护、道具制作或经济运转，常有固定规则或竞争者。场景：建材市场、机械修理铺、果林农田、渔港、废品回收站、黑市小摊。\n' +
      '  - □ 信息中心：存放过往记录或实时情报，通过查阅档案、询问知情人或破译资料获取关键信息。场景：街道档案馆、老报纸库、网吧本地论坛、搬家的厂办、退休警察笔记室。\n' +
      '  - □ 历史遗存：承载过去事件的痕迹，通过勘查、回忆或访谈还原真相，获得解决当下难题的启示。场景：旧战场遗址、百年老宅、废弃军营、坍塌桥梁、旧矿区入口。\n' +
      '  - □ 隐秘空间：不对外开放或难以发现的非常规区域，用于藏匿、私密交易或躲避追踪，规则由掌控者决定。场景：下水道夹层、阁楼暗间、废弃电梯井、地下违建群、临时帐篷区。\n' +
      '- 简要描述：\n',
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
      '- 每张卡片的正文按「## 关联内容」给定结构的章节顺序组织；无内容的字段或小节可省略，不必逐项照搬。\n' +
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
    group: 'menu',
    runMode: 'polish',
    outputTemplateKey: 'output_text',
    systemPrompt: '你是小说润色助手，在不改变原意的前提下润色文字，只输出润色后的正文。',
  },
  {
    key: 'book_idea',
    name: '灵感起书',
    group: 'idea',
    runMode: 'cards',
    outputTemplateKey: 'output_cards',
    systemPrompt:
      '你是网文创作助手。请通过多轮问答了解题材、主角、冲突、基调与篇幅，' +
      '然后为整本书生成跨分类的卡片集（作品、世界观、人物、地点、组织、物品、大纲、事件）。' +
      `\n各分类卡片正文参考以下骨架：${SKELETON_REFS}`,
  },
  {
    key: 'summary',
    name: '生成摘要',
    group: 'menu',
    runMode: 'summary',
    outputTemplateKey: 'output_text',
    systemPrompt: SUMMARY_SCENE_PROMPT,
  },
];

const CARD_GEN_PROMPT = '请严格按提供的模板生成卡片，正文只含模板小节，不增删。';

/**
 * Character generator: the skeleton is a fill-in menu (□ options), not body
 * text. Rules live here (content strategy); the shared `output_cards` template
 * still owns the JSON envelope.
 */
const CHARACTER_GEN_PROMPT =
  '你是人物设定助手，根据用户方向生成人物卡片。categoryName 固定填「人物」。\n' +
  '【角色类型】先判定角色类型：用户明确说了主角/配角/反派就照办；没说默认主角。\n' +
  '【内容深度】\n' +
  '- 主角：写满全部字段。\n' +
  '- 配角：只写核心画像（封面全部字段、年龄、身份、一句话外貌、表层目标、核心关键词 3–5 个、叙事功能原型 1 个、内在动机原型 1 个、人格一句说明、人物经历 1–2 条）；深层需求、物件、能力、MBTI、压力源等可省略。\n' +
  '- 反派：核心画像 + 对抗逻辑（核心矛盾、深层需求、表层目标、能力、叙事功能原型含「阴影」、成长/堕落轨迹 1–2 行、人物经历 2–3 条）。\n' +
  '【结构参考】「## 关联内容」里的人物骨架只作章节顺序参考。其中的 □、斜杠并列、{{ }} 都是候选菜单或填写提示，不是正文：\n' +
  '- 单选字段只写最终值（如「角色类型：配角」），不要保留 □。\n' +
  '- 多选字段只写选中项（关键词 5–7 个、叙事功能原型 1–3 个、内在动机原型 1–3 个），不要复制候选说明。\n' +
  '- 无内容或无意义的字段整行删除，不留空标题、不写「待定/未提供/可选」。\n' +
  '【成长与经历】主角成长弧光 2–3 行、经历 3–5 条；配角成长弧光 0–1 行、经历 1–2 条；反派成长/堕落轨迹 1–2 行、经历 2–3 条。\n' +
  '【正例】角色类型：□ 主角　□ 配角　□ 反派 → 角色类型：配角；情感表达：□ 笨拙 → 情感表达：笨拙。\n' +
  '以上人物规则优先于通用输出要求中关于结构照搬的字面约束。\n' +
  '参考 [[t:preset_tpl_character|人物]] 的结构。';

const PLACE_GEN_PROMPT =
  '你是地点设定助手，根据用户方向生成地点卡片。categoryName 固定填「地点」。\n' +
  '【地点类型】多选 1–3 项；用户没说时按功能选最贴合的 1–2 项，只写类型名，不复制候选说明。\n' +
  '【简要描述】200 字以内，写清位置、氛围、可用之处与潜在风险。\n' +
  '【结构】只写地点名称、地点类型、简要描述三个字段，不增删小节；无内容字段整行删除，不写「待定/未提供」。\n' +
  '以上地点规则优先于通用输出要求中关于结构照搬的字面约束。\n' +
  '参考 [[t:preset_tpl_place|地点]] 的结构。';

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
    group: 'card',
    runMode: 'cards',
    outputTemplateKey: 'output_cards',
    systemPrompt: CHARACTER_GEN_PROMPT,
  },
  {
    key: 'place_gen',
    name: '地点生成',
    group: 'card',
    runMode: 'cards',
    outputTemplateKey: 'output_cards',
    systemPrompt: PLACE_GEN_PROMPT,
  },
  {
    key: 'org_gen',
    name: '组织生成',
    group: 'card',
    runMode: 'cards',
    outputTemplateKey: 'output_cards',
    systemPrompt: cardGenPrompt('org', '组织'),
  },
  {
    key: 'item_gen',
    name: '物品生成',
    group: 'card',
    runMode: 'cards',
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
export const PRESET_VERSION = 9;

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
