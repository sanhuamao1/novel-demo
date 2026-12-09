import {
  CARD_GENERATION_RULES,
  POLISH_PROMPT,
  SUMMARY_PROMPT,
  getCardModule,
} from '../db/prompts';
import {
  STAGE1_SETUP_PROMPT,
  STAGE2_CHARACTER_PROMPT,
  STAGE4_OUTLINE_PROMPT,
  STAGE_WORLD_PROMPT,
} from './stagePrompts';
import { CAPABILITY } from './keys';
import type { SceneModelJson } from './sceneModel';
/**
 * Built-in capabilities are code constants (never editable rows). A capability
 * defines how to generate (prompt), whether it runs as a tool-using agent or a
 * plain one-shot text action (`kind`), and its default model overrides. It
 * carries NO default associations — the agent retrieves cards on demand.
 *
 *   - agent → conversation/agent loop with retrieval + terminal tools
 *             (chat / 导向 stages / card generation)
 *   - text  → plain streaming text action, no tools (polish / summary)
 *
 * Users customize by: (a) saving a preset, and (b) advanced global overrides of
 * `prompt` / `model` stored in app_settings.
 */
export type CapabilityKind = 'agent' | 'text';

export type Capability = {
  key: string;
  name: string;
  icon: string;
  prompt: string;
  kind: CapabilityKind;
  model?: SceneModelJson;
  /** Offered in the editor AI bar (plain text one-shots: polish / summary). */
  editorAction?: boolean;
};

/**
 * Build the card-generation instruction for one category at session setup.
 * Category name + its skeleton's generation guide are injected so a single
 * generic `card` capability can generate for any (preset or custom) category.
 * The skeleton body itself is not injected — the agent reads the template (and,
 * when updating, the existing card) via its read-only tools.
 */
export function buildCardInstruction(
  categoryName: string,
  moduleKey: string | null,
  isDocument: boolean,
): string {
  const guide = moduleKey ? getCardModule(moduleKey)?.guide ?? '' : '';
  const target = isDocument ? '文档' : '卡片';
  const templateHint = moduleKey
    ? `正文先用 read_template 读取「${moduleKey}」骨架（模板 key 与分类 key 相同），按其小节与顺序填写（格式细则见下方卡片格式，不要照抄示例）；更新已有${target}前先用 read_card 读取其当前正文。`
    : `正文按对应分类骨架的小节与顺序填写（格式细则见下方卡片格式，不要照抄示例）；更新已有${target}前先读取其当前正文。`;
  return [
    `你是「${categoryName}」设定助手，根据用户方向生成${target}。`,
    `categoryName 固定填「${categoryName}」。`,
    templateHint,
    CARD_GENERATION_RULES,
    guide,
    '【产出方式】要出卡就调用 emit_cards 工具；仅当用户只是讨论、征求意见、解释设定，或需要做选择时才例外（需要选择时调用 ask_question）。',
  ]
    .filter(part => part && part.trim())
    .join('\n');
}

export const CAPABILITIES: Capability[] = [
  {
    key: CAPABILITY.chat,
    name: '默认对话',
    icon: 'ai',
    prompt: '',
    kind: 'agent',
  },
  {
    key: CAPABILITY.polish,
    name: '润色',
    icon: 'edit',
    editorAction: true,
    prompt: POLISH_PROMPT,
    kind: 'text',
  },
  {
    key: CAPABILITY.summary,
    name: '生成摘要',
    icon: 'list',
    editorAction: true,
    prompt: SUMMARY_PROMPT,
    kind: 'text',
  },
  {
    key: CAPABILITY.map_work,
    name: '导向·作品与人物',
    icon: 'idea',
    prompt: STAGE1_SETUP_PROMPT,
    kind: 'agent',
  },
  {
    key: CAPABILITY.map_world,
    name: '导向·故事基础建设',
    icon: 'globe',
    prompt: STAGE_WORLD_PROMPT,
    kind: 'agent',
  },
  {
    // 旧阶段②，已并入阶段①；仅供历史会话读取，不再被任何阶段引用。
    key: CAPABILITY.map_character,
    name: '导向·核心人物',
    icon: 'users',
    prompt: STAGE2_CHARACTER_PROMPT,
    kind: 'agent',
  },
  {
    key: CAPABILITY.map_outline,
    name: '总纲生成',
    icon: 'list',
    prompt: STAGE4_OUTLINE_PROMPT,
    kind: 'agent',
  },
  {
    key: CAPABILITY.card,
    name: '卡片生成',
    icon: 'ai',
    prompt: '',
    kind: 'agent',
  },
];

const BY_KEY = new Map(CAPABILITIES.map(capability => [capability.key, capability]));

export function getCapability(key: string | null | undefined): Capability | null {
  if (!key) {
    return null;
  }
  return BY_KEY.get(key) ?? null;
}

export function isKnownCapability(key: string | null | undefined): boolean {
  return !!key && BY_KEY.has(key);
}

/** Editor AI bar actions (plain text one-shots). */
export function listMenuCapabilities(): Capability[] {
  return CAPABILITIES.filter(capability => capability.editorAction);
}

/**
 * Capabilities offered in the AI-Tab 能力/预设 picker: only the default chat.
 * Card generation is reached from a category's 「AI 生成」, not this picker.
 */
export function listChatPickerCapabilities(): Capability[] {
  return CAPABILITIES.filter(capability => capability.key === CAPABILITY.chat);
}

/**
 * Merge a global advanced override (prompt / model only) over a capability.
 * See `db/repos/capabilityOverrides.ts`.
 */
export type CapabilityOverride = {
  prompt?: string;
  model?: SceneModelJson;
};

export function applyCapabilityOverride(
  capability: Capability,
  override: CapabilityOverride | null | undefined,
): Capability {
  if (!override) {
    return capability;
  }
  const prompt =
    typeof override.prompt === 'string' && override.prompt.trim()
      ? override.prompt
      : capability.prompt;
  const model = override.model ? override.model : capability.model;
  return { ...capability, prompt, model };
}
