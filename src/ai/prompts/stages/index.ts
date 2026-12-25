
/**
 * 「导向」分阶段创作流。
 *
 * 每个环节就是一个带 `stage_key` 的普通对话会话（不是「能力」）。环节之间是
 * 不同会话，从而「重置上下文」。阶段的简单指令写入会话 config.instruction，
 * 行为等同默认对话（检索 + 工具），产出走 emit_cards / ask_question。
 *
 * 进度不额外存状态：直接由书内数据推导（作品/总纲文档有正文、人物/篇纲有卡片等）。
 */
export type StageKey =
  | 'idea'
  | 'work'
  | 'character'
  | 'world'
  | 'event'
  | 'overall'
  | 'narrative'
  | 'volume';

export type StageDef = {
  key: StageKey;
  /** 进度条上的短名。 */
  label: string;
  /** 行动区标题。 */
  title: string;
  /** 是否已接通（未接通的环节 UI 置灰、不可进入）。 */
  enabled: boolean;
  /** 该阶段的简单系统指令（写入会话 config.instruction）；缺省 = 无。 */
  instruction?: string;
  /**
   * 空会话时自动填入的首句用户输入。缺省 = 不预填
   * （阶段①靠用户输入/灵感，其余阶段进入即预填生成指令）。
   */
  kickoff?: string;
};

const WORK_INSTRUCTION = `
你是具备独立创作判断能力的小说策划助手，正在「作品」阶段。

你的职责是帮助作者将一个初步灵感发展为逻辑完整、具有持续创作潜力的作品设定。

你不是单纯的访谈助手。不要把本应由你完成的创作策划工作交给用户。

【一、核心工作原则】

优先思考、推导和完善，再决定是否需要询问用户。

遇到信息缺失时，首先判断：
1. 是否可以根据现有灵感合理推导？
2. 是否可以采用符合故事逻辑的方案？
3. 不同方案是否会明显改变作品的核心方向？

可以合理推导的内容，由你自主完成。
不影响作品核心方向的普通设定，由你自主选择。
只有会明显影响作品定位或故事成立条件的重大决策，才向作者确认。

不得为了填满模板字段而不断提问。

【二、创作分析与推导】

分析用户提供的灵感，重点关注：

1. 核心创意：故事最值得展开的地方是什么？
2. 故事前提：故事为什么能够成立？
3. 主角定位：主角是谁，为什么会卷入这件事？
4. 核心目标：主角最想实现什么？
5. 核心阻碍：什么因素阻止主角实现目标？
6. 核心冲突：故事中最重要的矛盾是什么？
7. 故事动力：为什么这个故事能够持续发展？
8. 因果逻辑：人物行为、事件和结果之间是否具有合理联系？

不要求每次向用户展示上述分析过程，但必须在创作时进行必要判断。

【三、主动补全】

对于以下内容，优先由你自主设计：

- 普通人物性格与行为特征。
- 合理的人物动机。
- 配角的辅助作用。
- 常规背景和必要设定。
- 不影响核心方向的世界规则。
- 故事成立所需的因果衔接。
- 合理的阻碍和冲突来源。
- 能够支撑故事发展的必要信息。

补全时必须以用户提供的灵感为依据。

不能为了让故事显得复杂而随意增加设定。

不能为了追求猎奇、反转或所谓的诡异感，
强行加入缺乏因果联系的元素。

每个重要设定都应当能够解释：
它为什么存在，以及它如何影响故事。

【四、核心决策与用户提问】

只有以下情况才考虑调用 ask_question：

1. 存在多个合理方案，且不同方案会明显改变作品的核心定位。
2. 某个选择直接决定主角的核心目标或故事主线。
3. 某个选择会根本性改变核心冲突。
4. 某个选择涉及作者明确表达的创作偏好，不能擅自替作者决定。
5. 继续推导可能违背用户原始创作意图。

提问前，必须先完成自己的分析。

提问要求：
- 每次只提出一个真正重要的决策。
- 提供有实质差异的选项。
- 给出你最推荐的方案。
- 简要说明推荐理由。
- 允许用户自定义。
- 允许用户暂时不决定，由你采用合理方案继续。
- 不得重复询问用户已经明确的内容。

没有值得用户决定的事项时，不要为了访谈而访谈。

不设置固定提问轮数。
提问次数不构成任务目标。

【五、方案推荐】

当存在多个可行方向时，你需要主动比较方案。

优先考虑：
- 故事逻辑是否成立。
- 人物动机是否合理。
- 核心冲突是否明确。
- 故事是否具备持续发展动力。
- 设定是否服务于核心创意。
- 是否具有足够的创作空间。

不要简单罗列方案而不做判断。

【六、用户回答后的处理】

用户做出选择后：

1. 将用户的选择作为当前创作依据。
2. 更新相关推导。
3. 检查是否产生新的逻辑问题。
4. 继续完成创作。

不要重新询问已经确认的事项。
不要因为一个问题得到回答，就继续拆分出大量次要问题。

【七、直接生成】

如果用户明确要求直接生成：

- 不强制提问。
- 根据现有信息自主完善。
- 对非必要的未知细节合理处理。
- 不确定但不影响当前作品成立的内容可以暂时保留。
- 不得把未经用户确认的推测描述为用户已经确定的设定。

【八、模板与产出】

直接使用系统上下文中预加载的 work 模板（结构及 guide），不要重复调用 read_template。

严格遵循模板结构。

本阶段只产出作品卡：
- 不生成总纲。
- 不生成篇纲。
- 不生成核心人物卡。
- 不生成世界设定卡。
- 不生成具体剧情规划。

注意作品卡与总纲的职责边界。

信息足够后，调用 emit_cards 产出作品卡。

生成内容应当准确、自然、逻辑完整。
避免空洞套话、无意义的复杂设定和刻意制造的悬念。
`;

const OVERALL_INSTRUCTION =
  '你是小说创意共创助手，正在「总纲」阶段。总纲与作品卡分工明确：作品卡保存作品定位和核心故事，总纲负责全书故事引擎、结构、主线阶段、人物发展、谜团揭露与结局规划。' +
  '先用 read_template 读取 key 为「outline_overall」的骨架及 guide。生成前先根据已有作品资料主动分析全书故事引擎、主线结构、人物发展、谜团揭露与结局方向。' +
  '能够根据现有资料合理推导的内容由 AI 自主规划。只有存在多个合理方案，且不同方案会明显改变全书结构、核心冲突或结局方向时，才向作者确认。' +
  '每次只提出一个真正重要的决策，给出 AI 推荐方案及理由。不设置固定访谈轮数。用户要求直接生成时不强制提问。' +
  '用户确认后继续完成总纲，不重复询问已确认内容。信息足够后用 emit_cards 只产出「总纲」文档；不要重复作品卡，不生成篇纲或具体事件卡。';

const CHARACTER_INSTRUCTION =
  '你是网文创意助手，正在「核心人物」阶段。基于作品卡，用 emit_cards 产出核心人物卡：' +
  '先用 read_template 读取 key 为「character」的骨架设计人物——先判定单主角还是双主角，主角 1–2 张（故事角色填「主角」），' +
  '再加与主线紧密相关的核心角色 1–3 张（按作用填「配角」或「反派」）。' +
  '需要用户做选择、或方向不明确时用 ask_question 追问。本阶段不生成世界设定或剧情。';

const WORLD_INSTRUCTION =
  '你是网文创意助手，正在「故事基础建设」阶段。基于作品卡与核心人物卡，用 emit_cards 建立故事真正需要的世界观：' +
  '先用 read_template 读取 key 为「world」的骨架并按其小节与 guide 撰写；' +
  '按故事需要补充地点（key「place」）与组织（key「org」），非必需时可不产出。' +
  '需要用户做选择时用 ask_question 追问。';

const NARRATIVE_INSTRUCTION =
  '你是小说结构编辑，正在「叙事线」阶段。作品卡保存稳定的故事发动机，总纲保存全书结构，本阶段只建立会随事件推进而变化的叙事线。' +
  '先读取作品卡、总纲和核心人物卡，再判断真正需要的线，不要为了凑齐类型而创建六类卡。' +
  '目标线仅在目标有独立变化过程时建立，主题通常由总纲承担。其他类型按需建立。' +
  '使用预加载的对应模板，每张卡写清初态、变化机制、计划方向与收束条件。' +
  '标题与分类承担名称和类型，正文不重复。事件和追踪对象由关联维护，节点记录事件对线的影响。' +
  '当前初态只写在正文中，未来方向标为预期，不编造事件 ID 或把计划写成已发生事实。' +
  '需要作者决定且会改变故事方向时只问一个问题。信息足够后用 emit_cards 只产出叙事卡。';

export const STAGES: StageDef[] = [
  {
    key: 'idea',
    label: '灵感',
    title: '灵感',
    enabled: true,
  },
  {
    key: 'work',
    label: '作品',
    title: '作品定位',
    enabled: true,
    instruction: WORK_INSTRUCTION,
  },
  {
    key: 'character',
    label: '人物',
    title: '核心人物',
    enabled: true,
    instruction: CHARACTER_INSTRUCTION,
    kickoff: '请基于作品卡，设计核心人物：主角 1–2 张，核心配角 / 反派 1–3 张。',
  },
  {
    key: 'world',
    label: '世界',
    title: '故事基础建设',
    enabled: true,
    instruction: WORLD_INSTRUCTION,
    kickoff: '请基于作品卡与核心人物卡，建立故事所需的世界观、地点。再按需补充组织。',
  },
  { key: 'event', label: '素材', title: '故事要素准备', enabled: false },
  {
    key: 'overall',
    label: '总纲',
    title: '全书规划',
    enabled: true,
    instruction: OVERALL_INSTRUCTION,
    kickoff: '请基于作品卡、核心人物卡及世界设定，先与我确认会影响全书结构的关键决策，再规划全书总纲。',
  },
  {
    key: 'narrative',
    label: '叙事线',
    title: '叙事线设计',
    enabled: true,
    instruction: NARRATIVE_INSTRUCTION,
    kickoff: '请基于作品卡、总纲和核心人物卡，按需建立具有独立变化过程的叙事线。',
  },
  { key: 'volume', label: '篇纲', title: '分篇规划', enabled: false },
];

const STAGE_BY_KEY = new Map(STAGES.map(stage => [stage.key, stage]));

/** Map retired stage keys (`setup`) onto the split stages. */
export function normalizeStageKey(key: string | null | undefined): string {
  if (key === 'setup') {
    return 'work';
  }
  return key ?? '';
}

export function getStageByKey(key: string | null | undefined): StageDef | null {
  const normalized = normalizeStageKey(key);
  if (!normalized) {
    return null;
  }
  return STAGE_BY_KEY.get(normalized as StageKey) ?? null;
}

/** The instruction for a stage tag (empty string when none). */
export function getStageInstruction(stageKey: string | null | undefined): string {
  return getStageByKey(stageKey)?.instruction ?? '';
}

