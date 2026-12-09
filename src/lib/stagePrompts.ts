import { CARD_GENERATION_RULES, getCardModule } from '../db/prompts';
import { PRESET_CATEGORIES } from '../db/presets';
import { CATEGORY } from './keys';

/**
 * 「导向」阶段提示词组装器。
 *
 * 每个阶段声明它的产物（每个产物 = 一张卡片，引用一个卡片模块），组装器把
 * 阶段框架 + 产物规格 + 各模块的生成指引拼成提示词。正文模板不在此出现——
 * 由 agent 通过 read_template 读取。新增阶段只写一份 `StageDef`。
 */
export type StageProduct = {
  /** categories 里的分类名，默认由 `moduleKey` 从预设分类查得。 */
  categoryName?: string;
  /** 对应卡片模块 key（提供生成指引），同时也用作预设分类 key。 */
  moduleKey: string;
  /** 产物备注，如「主角」。 */
  note?: string;
  /** 自定义产物规格（覆盖默认「一张」），如「主角 1 张 + 核心角色 2–4 张」。 */
  detail?: string;
  /** 可选项：按故事需要判断是否生成，不强制出卡。 */
  optional?: boolean;
};

/** Resolve a category's display name from its key (preset categories). */
function categoryNameOf(moduleKey: string): string {
  return PRESET_CATEGORIES.find(category => category.key === moduleKey)?.name ?? moduleKey;
}

export type StageDef = {
  /** 阶段序号标题，如「第一阶段：作品与核心人物」。 */
  title: string;
  /** 一句话角色定位。 */
  role: string;
  products: StageProduct[];
  /** 额外阶段规则（可选）。 */
  extra?: string;
};

/** Join the generation guides referenced by a stage's products (deduped). */
function collectGuides(products: StageProduct[]): string {
  const seen = new Set<string>();
  const guides: string[] = [];
  for (const product of products) {
    const module = getCardModule(product.moduleKey);
    if (!module || !module.guide || seen.has(module.key)) {
      continue;
    }
    seen.add(module.key);
    guides.push(module.guide);
  }
  return guides.join('\n');
}

/** Build a stage's system prompt from its definition. */
export function buildStagePrompt(def: StageDef): string {
  const productLines = def.products
    .map(product => {
      const name = product.categoryName ?? categoryNameOf(product.moduleKey);
      const key = product.moduleKey ? `（骨架模板 key：${product.moduleKey}）` : '';
      const optional = product.optional ? '（可选：按故事需要判断，不必强出）' : '';
      if (product.detail) {
        return `- categoryName 为「${name}」：${product.detail}${key}${optional}`;
      }
      const note = product.note ? `（${product.note}）` : '';
      return `- categoryName 为「${name}」一张${note}${key}${optional}`;
    })
    .join('\n');

  const parts = [
    `你是网文创意助手，正在「导向」${def.title}：${def.role}`,
    `【产物】调用 emit_cards 工具产出以下卡片（卡片作为该工具的参数提交）：\n${productLines}`,
    '【正文】先用 read_template 读取下列各产物的骨架模板，模板 key 已在产物行标注（如 work、character），直接按该 key 读取；按其小节与顺序填写，不要凭记忆臆造小节；需要参考或更新已有卡片时用 read_card 读取当前正文。',
    '【对话】用户可能点选灵感，也可能直接描述想法；未采纳前可继续对话，按反馈修订卡片；需要用户做选择时调用 ask_question。',
    CARD_GENERATION_RULES,
  ];

  const guides = collectGuides(def.products);
  if (guides) {
    parts.push(guides);
  }
  if (def.extra && def.extra.trim()) {
    parts.push(def.extra.trim());
  }
  return parts.join('\n') + '\n';
}

/** 阶段①：作品定位与核心人物，一次生成作品卡 + 核心人物卡。 */
export const STAGE1_SETUP_DEF: StageDef = {
  title: '第一阶段：作品与核心人物',
  role: '根据用户的灵感同时生成作品卡与核心人物卡：先定作品定位，再据此设计主角与真正推动主线的核心角色；本阶段不生成世界设定或剧情。',
  products: [
    { moduleKey: CATEGORY.work },
    {
      moduleKey: CATEGORY.character,
      detail:
        '依据同一条回复中的作品卡：先判定故事是单主角还是双主角（依据作品卡的主线、关系与冲突，不要默认单主角）；主角 1–2 张（角色类型都填「主角」，双主角各自一张卡）；再加与主线紧密相关的核心角色 1–3 张（各一张卡，按作用填「配角」或「反派」）',
    },
  ]
};

export const STAGE1_SETUP_PROMPT = buildStagePrompt(STAGE1_SETUP_DEF);

/** 阶段②：故事基础建设，建立故事真正需要的世界观，并按需补充地点与组织。 */
export const STAGE_WORLD_DEF: StageDef = {
  title: '第二阶段：故事基础建设',
  role: '基于作品卡与核心人物卡，建立故事真正需要的基础设定。',
  products: [
    { moduleKey: CATEGORY.world },
    { moduleKey: CATEGORY.place, optional: true, detail: '按需 0–N 张' },
    { moduleKey: CATEGORY.org, optional: true, detail: '按需 0–N 张' },
  ]
};

export const STAGE_WORLD_PROMPT = buildStagePrompt(STAGE_WORLD_DEF);

/** 旧阶段②：核心人物设计，已并入阶段①；保留给历史会话读取。 */
export const STAGE2_CHARACTER_DEF: StageDef = {
  title: '第二阶段：核心人物设计',
  role: '基于作品卡，判定单主角还是双主角，生成主角与真正推动主线的核心角色卡。',
  products: [
    {
      moduleKey: CATEGORY.character,
      detail:
        '先判定故事是单主角还是双主角（依据作品卡的主线、关系与冲突，不要默认单主角）；主角 1–2 张（角色类型都填「主角」，双主角各自一张卡）；再加与主线紧密相关的核心角色 2–4 张（各一张卡，按作用填「配角」或「反派」）',
    },
  ],
  extra:
    '【服从作品卡】人物的核心目标、核心冲突与关键关系沿用作品卡，不自作主张改写；发现作品卡有硬伤先指出，不要掩盖。\n' +
    '【主角判定】先判断单主角还是双主角：若故事核心是两人并重的关系/对抗（双雄、双女主、双向奔赴、宿敌双线等）则为双主角，出 2 张「主角」卡；否则单主角 1 张。判定结果不写入正文、不解释理由。\n' +
    '【角色】核心角色只取与主线目标、核心冲突、关系张力真正相关的人物，不要凑数；每个角色单独一张卡，title 写角色名。\n' +
    '【关系】依据作品卡的核心人物关系定位，保证人物之间的基础关系与初始状态一致；不提前规划完整关系发展，关系线留到全书规划阶段。\n' +
    '【阶段边界】本阶段只出人物卡；世界观、组织、地点留到第三阶段，不凭空补造重大设定。',
};

export const STAGE2_CHARACTER_PROMPT = buildStagePrompt(STAGE2_CHARACTER_DEF);

/** 阶段④：基于作品卡、世界观与全部人物卡生成总纲（本次暂未接入进度条）。 */
export const STAGE4_OUTLINE_DEF: StageDef = {
  title: '第四阶段：全书规划',
  role: '基于已有的作品卡、世界观与全部人物卡（主角/配角/反派），自行选择最合适的叙事框架，生成全书总纲。',
  products: [
    {
      moduleKey: CATEGORY.outline_overall,
      detail:
        '一张；按骨架逐节填写，先复评篇幅，再展开主线阶段、人物与关系轨迹、伏笔、结局与篇章规划索引',
    },
  ],
  extra:
    '【服从作品卡】核心冲突、主驱动、主角目标与核心关系沿用作品卡，不自作主张改写；发现作品卡有硬伤先指出，不要掩盖。\n' +
    '【框架】由故事特点选择主框架（三幕剧/斯奈德节拍表/英雄之旅/起承转合/多线并行/单元剧/环形/非线性/自定义），不必套满全部节点；框架服务于故事，不反过来。\n' +
    '【粒度】总纲只写宏观因果与阶段结果，具体场景、对话、倒计时、道具操作留给篇纲。',
};

export const STAGE4_OUTLINE_PROMPT = buildStagePrompt(STAGE4_OUTLINE_DEF);
