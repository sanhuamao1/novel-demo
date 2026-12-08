import { POLISH_PROMPT, SUMMARY_PROMPT, getCardModule } from '../db/prompts';
import { STAGE1_WORK_PROMPT, STAGE2_WORK_PROMPT } from './stagePrompts';
import type { CapabilitySource } from './contentRefs';
import { CAPABILITY, CATEGORY, OUTPUT } from './keys';
import { parseSceneModel, type SceneModelJson } from './sceneModel';

/**
 * Built-in capabilities are code constants (never editable rows). A capability
 * defines how to generate (prompt), what it may output (output), its default
 * model overrides, and its default associations (`sources`).
 *
 * Users customize by: (a) saving a preset on top of a capability, and
 * (b) advanced global overrides of `prompt` / `model` stored in app_settings.
 */
export type CapabilityOutput = (typeof OUTPUT)[keyof typeof OUTPUT];

export type Capability = {
  key: string;
  name: string;
  icon: string;
  prompt: string;
  output: CapabilityOutput;
  model?: SceneModelJson;
  sources: CapabilitySource[];
  /** Offered in the editor AI bar (plain text one-shots: polish / summary). */
  editorAction?: boolean;
};

/**
 * Build the card-generation instruction for one category at session setup.
 * Category name + its skeleton's generation guide are injected so a single
 * generic `card` capability can generate for any (preset or custom) category.
 */
export function buildCardInstruction(
  categoryName: string,
  moduleKey: string | null,
  isDocument: boolean,
): string {
  const guide = moduleKey ? getCardModule(moduleKey)?.guide ?? '' : '';
  const target = isDocument ? '文档' : '卡片';
  return [
    `你是「${categoryName}」设定助手，根据用户方向生成${target}。`,
    `categoryName 固定填「${categoryName}」。`,
    '正文按「骨架模板」中对应分类的骨架小节与顺序填写（格式细则见输出要求，不要照抄示例）。',
    guide,
    '【输出形态】默认以卡片形式产出或修改设定；仅当用户只是讨论、征求意见、解释设定，或需要做选择时才例外（具体路由与格式见「输出要求」）。',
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
    output: OUTPUT.auto,
    sources: [],
  },
  {
    key: CAPABILITY.polish,
    name: '润色',
    icon: 'edit',
    editorAction: true,
    prompt: POLISH_PROMPT,
    output: OUTPUT.text,
    sources: [],
  },
  {
    key: CAPABILITY.summary,
    name: '生成摘要',
    icon: 'list',
    editorAction: true,
    prompt: SUMMARY_PROMPT,
    output: OUTPUT.text,
    sources: [{ kind: 'chapter', current: true }],
  },
  {
    key: CAPABILITY.map_work,
    name: '导向',
    icon: 'idea',
    prompt: STAGE1_WORK_PROMPT,
    output: OUTPUT.auto,
    sources: [
      { kind: 'template', key: CATEGORY.work },
      { kind: 'template', key: CATEGORY.character },
      { kind: 'template', key: CATEGORY.world },
      { kind: 'template', key: CATEGORY.org },
      { kind: 'template', key: CATEGORY.place },
    ],
  },
  {
    key: CAPABILITY.map_outline,
    name: '总纲生成',
    icon: 'list',
    prompt: STAGE2_WORK_PROMPT,
    output: OUTPUT.auto,
    sources: [
      { kind: 'template', key: CATEGORY.outline_overall },
      { kind: 'cards', key: CATEGORY.work },
      { kind: 'cards', key: CATEGORY.character },
    ],
  },
  {
    key: CAPABILITY.card,
    name: '卡片生成',
    icon: 'ai',
    prompt: '',
    output: OUTPUT.auto,
    sources: [],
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

/** Output-protocol block text for a capability's output type (see `protocolForOutput`). */
export function outputProtocolOf(output: CapabilityOutput): CapabilityOutput {
  return output;
}

/** Safe-cast a raw `scene_model_json`-style object to `SceneModelJson`. */
export function normalizeModelOverride(raw: unknown): SceneModelJson {
  return parseSceneModel(typeof raw === 'string' ? raw : JSON.stringify(raw ?? {}));
}
