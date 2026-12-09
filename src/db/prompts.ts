/**
 * 内置提示词集中处（方便直接修改）。
 *
 * 这里只放「文本内容」，不含结构 / 组装逻辑：
 *   - 骨架模板正文由 `db/presets.ts` 组装进 `SKELETONS` 并播种到 `md_templates`；
 *   - 能力提示词由 `lib/capabilities.ts` 直接引用（代码常量，不进数据库），
 *     所以改动即生效，无需 bump `PRESET_VERSION`。
 * 仅骨架正文改动时，才需要 bump `PRESET_VERSION` 触发重播种。
 *
 * 卡片骨架统一放在 `src/db/skeletons/*.md`：每份 `.md` = 正文模板 + 末尾
 * ```` ```guide ```` 围栏内的生成指引。`SKELETON_PROMPTS` 与 `getCardModule`
 * 都由 `CARD_MODULES` 派生——新增卡片只加一份 md + 一行 `cardModule`。
 * 单段长提示词（如「一句话故事」种子）放在 `src/db/prompts/*.md`。
 */

import characterMd from './skeletons/character.md';
import placeMd from './skeletons/place.md';
import orgMd from './skeletons/org.md';
import itemMd from './skeletons/item.md';
import worldMd from './skeletons/world.md';
import workMd from './skeletons/work.md';
import outlineOverallMd from './skeletons/outline_overall.md';
import outlineVolumeMd from './skeletons/outline_volume.md';
import eventMd from './skeletons/event.md';
import narrativeGoalMd from './skeletons/narrative_goal.md';
import narrativeRelationMd from './skeletons/narrative_relation.md';
import narrativeGrowthMd from './skeletons/narrative_growth.md';
import narrativeSuspenseMd from './skeletons/narrative_suspense.md';
import narrativeWorldMd from './skeletons/narrative_world.md';
import narrativeThemeMd from './skeletons/narrative_theme.md';
import characterNameMd from './skeletons/character_name.md';
import oneLineStoryMd from './prompts/one_line_story.md';
import { splitCardModule, type CardModule } from '../lib/cardModule';
import { CATEGORY } from '../lib/keys';

export type SkeletonPrompt = {
  key: string;
  name: string;
  content: string;
};

/** 人物命名原则（纯文本）：来自 `skeletons/character_name.md`。 */
export const CHARACTER_NAME_PRINCIPLES = characterNameMd.trim();

/**
 * 姓名生成规则模板（`kind='rule'`）。与 `character_name.md` 同源，顶部加一段
 * 「对话中 @ 引用时怎么用」的说明，使 `@` 它即是一个自包含的起名技能。
 */
const CHARACTER_NAME_TEMPLATE = [
  '【规则用途】在对话中被 @ 引用、为人物起名/取名时使用。',
  '1. 结合被 @ 的人物卡（时代、地域、社会阶层、性别、性格、背景、已有姓名）命名。',
  '2. 未提供人物信息时，按用户描述推断合理背景。',
  '3. 以纯文本列出 5–10 个候选姓名，各附一句贴合人物的简短说明。',
  '4. 不要输出 cards / question JSON，也不要只给一个名字。',
  '---',
  CHARACTER_NAME_PRINCIPLES,
].join('\n');

/** 独立规则模板（不进 `CARD_MODULES`，不绑定任何分类）。 */
export const RULE_TEMPLATES: SkeletonPrompt[] = [
  { key: 'gen_character_name', name: '人物姓名生成规则', content: CHARACTER_NAME_TEMPLATE },
];

/** Build a card module from its raw text (template [+ ```guide fence + guide]). */
function cardModule(key: string, name: string, raw: string): CardModule {
  return { key, name, ...splitCardModule(raw) };
}

/** Append the single-name naming rule to a card module's guide (character only). */
function withNamingGuide(module: CardModule): CardModule {
  const block = `【人物命名】为人物取名时只给出一个最贴合其身份、背景与气质的姓名，遵循以下规则：\n${CHARACTER_NAME_PRINCIPLES}`;
  return { ...module, guide: module.guide ? `${module.guide}\n\n${block}` : block };
}

/** 15 份卡片模块：正文模板 + 生成指引同源。按展示顺序排列。 */
export const CARD_MODULES: CardModule[] = [
  withNamingGuide(cardModule(CATEGORY.character, '人物', characterMd)),
  cardModule(CATEGORY.place, '地点', placeMd),
  cardModule(CATEGORY.org, '组织', orgMd),
  cardModule(CATEGORY.item, '物品', itemMd),
  cardModule(CATEGORY.world, '世界观', worldMd),
  cardModule(CATEGORY.work, '作品', workMd),
  cardModule(CATEGORY.outline_overall, '总纲', outlineOverallMd),
  cardModule(CATEGORY.outline_volume, '篇纲', outlineVolumeMd),
  cardModule(CATEGORY.event, '事件', eventMd),
  cardModule(CATEGORY.narrative_goal, '目标线', narrativeGoalMd),
  cardModule(CATEGORY.narrative_relation, '关系线', narrativeRelationMd),
  cardModule(CATEGORY.narrative_growth, '成长线', narrativeGrowthMd),
  cardModule(CATEGORY.narrative_suspense, '悬疑线', narrativeSuspenseMd),
  cardModule(CATEGORY.narrative_world, '世界线', narrativeWorldMd),
  cardModule(CATEGORY.narrative_theme, '主题线', narrativeThemeMd),
];

/** 15 份骨架模板正文（`kind='skeleton'`），由 `CARD_MODULES` 派生。 */
export const SKELETON_PROMPTS: SkeletonPrompt[] = CARD_MODULES.map(module => ({
  key: module.key,
  name: module.name,
  content: module.template,
}));

const MODULE_BY_KEY = new Map(CARD_MODULES.map(module => [module.key, module]));

export function getCardModule(key: string): CardModule | null {
  return MODULE_BY_KEY.get(key) ?? null;
}

/**
 * 文风候选与简述。从作品卡抽出、暂不进入任何卡片正文，供后续文风相关功能
 * （如写作台、章节生成）复用。
 */
export const WRITING_STYLE_PROMPT =
  '文风候选（单选）：古龙体 / 金庸体 / 网文爽文体 / 传统文学体 / 王朔体 / 余华体 / 意识流体 / 极简白描体 / 影视画面体 / 散文诗体 / 克苏鲁翻译体 / 番剧轻小说体\n' +
  '简述：古龙体=短句对仗留白冷峻；金庸体=典雅厚重群像稳健；网文爽文体=短段落强冲突金手指钩子；传统文学体=凝练考究心理隐喻；王朔体=京味口语调侃反讽；余华体=冷峻克制零度白描；意识流体=长句流动感官浓密；极简白描体=动词驱动形容词极省；影视画面体=镜头感场景切换；散文诗体=抒情意象密集；克苏鲁翻译体=欧化长句未知恐惧；番剧轻小说体=对话密集吐槽内心戏。';

/** 「导向」空对话时的「一句话故事」种子生成（一次性、非流式）。 */
export const ONE_LINE_STORY_PROMPT = oneLineStoryMd.trim();

/** 润色（全局场景，一次性）。 */
export const POLISH_PROMPT =
  '你是小说润色助手，在不改变原意的前提下润色文字，只输出润色后的正文。';

/** 章节摘要（全局场景，一次性）。 */
export const SUMMARY_PROMPT =
  '你是小说编辑，用 1–2 句话概括本章关键情节与人物状态，只输出摘要正文。';

/**
 * 跨卡片通用的生成约束。各卡片模块的 guide 入口（阶段装配 / 单卡生成）
 * 共享这一段，只注入一次，避免每份 guide 重复同一批原则。
 */
export const CARD_GENERATION_RULES =
  '【通用生成原则】\n' +
  '- 不擅自添加用户未确定的设定。\n' +
  '- 信息不足时标注待定，必要时询问最关键的缺失信息。\n' +
  '- 不为填满字段而制造内容，不为追求丰富度扩大规模。\n' +
  '- 不把未确定的推测写成既定事实。\n' +
  '- 用户已确定的核心创意优先保留，不擅自推翻。\n' +
  '- 不强制所有卡片备某类元素，按实际需要决定。';

/** 卡片正文的通用输出约定（人物/地点/组织/物品/访谈共用，运行时按 role 注入）。 */
export const CARD_OUTPUT_RULES =
  '【卡片格式】\n' +
  '- 一张卡片只对应一个实体。\n' +
  '- categoryName 用分类名称本身，title 只写名称本身。\n' +
  '- 正文只含模板里的小节，顺序照模板，不增删、不合并小节。\n' +
  '- 模板里每个字段的（括号提示）只是填写说明，不是正文：删除括号内容，写成「字段：值」。\n' +
  '- 单选字段只写选中的一项；多选字段用「、」连接，不罗列全部候选、不带 □、不带斜杠。\n' +
  '- 模板末尾的 ```guide 代码块是内部生成指引，只供你判断，禁止把其内容写入正文。\n' +
  '- 无内容或无意义的字段整行删除。\n' +
  '【产出方式】\n' +
  '- 要出卡就调用 emit_cards 工具，把卡片作为该工具的参数提交；不要输出任何 JSON 文本，也不要用 <tool_call>/<function>/<parameter> 之类包裹，没有名为 cards 的工具。\n' +
  '【新建与更新】\n' +
  '- 新建卡片：item 不带 id，只给 categoryName / title / contentMd。\n' +
  '- 更新已有卡片：item 必须带 id，且该卡片的分类必须与 categoryName 一致；contentMd 写更新后的【完整正文】，不是补丁或片段。\n' +
  '- id 以检索结果（search_cards / read_card 等）里给出的卡片 id 为准，不要臆造；无法确认 id 或分类不一致时按新建处理（不带 id）。\n' +
  '- 卡片正文里涉及其他卡片时直接写其名称（纯文本），不要使用 [[c:…]] / [[t:…]] 之类的引用语法，也不要写「待分配」等占位。\n';

/** 需要用户做选择时，走 ask_question 工具（而非正文 JSON）。 */
export const ASK_QUESTION_RULE =
  '【追问方式】\n' +
  '- 需要用户从选项里做选择时，调用 ask_question 工具给出问题与候选；不要输出 question JSON 文本。\n' +
  '- 只有核心方向确实缺失、或与用户已给信息矛盾时才追问最关键的一点。';
