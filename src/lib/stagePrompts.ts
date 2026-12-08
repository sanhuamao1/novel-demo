import { getCardModule } from '../db/prompts';
import { PRESET_CATEGORIES } from '../db/presets';
import { CATEGORY } from './keys';

/**
 * 「导向」阶段提示词组装器。
 *
 * 每个阶段声明它的产物（每个产物 = 一张卡片，引用一个卡片模块），组装器把
 * 阶段框架 + 产物规格 + 各模块的生成指引拼成提示词。正文模板不在此出现——
 * 它作为「骨架模板」由能力来源注入。新增阶段只写一份 `StageDef`。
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
  /** 阶段序号标题，如「第一阶段：生成作品卡和核心角色」。 */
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
      const optional = product.optional ? '（可选：按故事需要判断，不必强出）' : '';
      if (product.detail) {
        return `- categoryName 为「${name}」：${product.detail}${optional}`;
      }
      const note = product.note ? `（${product.note}）` : '';
      return `- categoryName 为「${name}」一张${note}${optional}`;
    })
    .join('\n');

  const parts = [
    `你是网文创意助手，正在「导向」${def.title}：${def.role}`,
    `【产物】输出一个 cards JSON，包含：\n${productLines}`,
    '【正文】严格按「骨架模板」里对应骨架的小节与顺序填写；只写小节内容，删除括号提示与候选，不写选择理由、不写框架解释。',
    '【对话】用户可能点选灵感，也可能直接描述想法；未采纳前可继续对话，按反馈修订卡片。',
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

/** 阶段①：生成作品卡 + 核心角色（主角 + 与主线紧密相关的核心角色）。 */
export const STAGE1_DEF: StageDef = {
  title: '第一阶段：生成作品卡和核心角色',
  role: '根据用户的灵感生成作品卡，并补全主角与核心角色；必要时补齐世界观、组织、地点设定卡。',
  products: [
    { moduleKey: CATEGORY.work },
    {
      moduleKey: CATEGORY.character,
      detail:
        '先判定故事是单主角还是双主角（依据用户输入的主线、关系与冲突，不要默认单主角）；主角 1–2 张（角色类型都填「主角」，双主角各自一张卡）；再加与主线紧密相关的核心角色 2–4 张（各一张卡，按作用填「配角」或「反派」）',
    },
    {
      moduleKey: CATEGORY.world
    },
    {
      moduleKey: CATEGORY.org,
      optional: true,
      detail: '主线涉及明确的阵营、势力、机构时才出 0–3 张；无组织冲突则整类省略',
    },
    {
      moduleKey: CATEGORY.place,
      optional: true,
      detail: '故事依赖标志性地点或关键场景时才出 0–3 张；无则整类省略',
    },
  ],
  extra:
    '【作品卡】作品卡的 title 写书名（依据题材与梗概拟具体、抓人的名字，不加《》），禁止写成「作品」「作品卡」等分类名。\n' +
    '【主角判定】先判断单主角还是双主角：若故事核心是两人并重的关系/对抗（双雄、双女主、双向奔赴、宿敌双线等）则为双主角，出 2 张「主角」卡；否则单主角 1 张。判定结果不写入正文、不解释理由。\n' +
    '【角色】核心角色只取与主线目标、核心冲突、关系张力真正相关的人物，不要凑数；每个角色单独一张卡，title 写角色名。\n' +
    '【核心方向】出卡前先厘清这些核心字段：题材/世界形态、主角身份与核心困境、主线目标与冲突、单/双主角、关键关系或情感基调。\n' +
    '【可选设定卡】作品卡与人物卡必出；世界观、组织、地点三类按故事需要判断，只有当它们承载真实设定或冲突时才出卡，宁缺勿滥、不凑数；不需要就整类省略，不要输出空卡占位。',
};

export const STAGE1_WORK_PROMPT = buildStagePrompt(STAGE1_DEF);

/** 阶段②：基于作品卡与全部人物卡生成总纲（结构由 outline_overall 骨架提供）。 */
export const STAGE2_DEF: StageDef = {
  title: '第二阶段：生成总纲',
  role: '基于已有的作品卡与全部人物卡（主角/配角/反派），按主叙事框架生成总纲。',
  products: [{ moduleKey: CATEGORY.outline_overall }],
};

export const STAGE2_WORK_PROMPT = buildStagePrompt(STAGE2_DEF);
