import {
  CARD_GEN_PROMPT,
  POLISH_PROMPT,
  SUMMARY_PROMPT,
  getCardModule,
} from '../db/prompts';
import { STAGE1_WORK_PROMPT } from './stagePrompts';
import type { CapabilitySource } from './contentRefs';
import { parseSceneModel, type SceneModelJson } from './sceneModel';

/**
 * Built-in capabilities are code constants (never editable rows). A capability
 * defines how to generate (prompt), what it may output (output), its default
 * model overrides, and its default associations (`sources`).
 *
 * Users customize by: (a) saving a preset on top of a capability, and
 * (b) advanced global overrides of `prompt` / `model` stored in app_settings.
 */
export type CapabilityKind = 'chat' | 'action' | 'generator' | 'idea';
export type CapabilityOutput = 'text' | 'cards' | 'auto';

export type Capability = {
  key: string;
  name: string;
  icon: string;
  kind: CapabilityKind;
  prompt: string;
  output: CapabilityOutput;
  model?: SceneModelJson;
  sources: CapabilitySource[];
  /** Category key this generator targets (character / place / …). */
  categoryKey?: string;
};

export const CAPABILITY_CHAT = 'chat';
export const CAPABILITY_POLISH = 'polish';
export const CAPABILITY_SUMMARY = 'summary';
export const CAPABILITY_IDEA = 'idea';

/**
 * Compose a card-generator prompt: role body (positioning) + category name +
 * skeleton reference + the card module's generation guide + output shape.
 */
function cardGenPrompt(roleBody: string, categoryName: string, moduleKey: string): string {
  const guide = getCardModule(moduleKey)?.guide ?? '';
  return [
    roleBody.trim(),
    `categoryName 固定填「${categoryName}」。`,
    '正文按「骨架模板」中对应分类的骨架小节与顺序填写（格式细则见输出要求，不要照抄示例）。',
    guide,
    '【输出形态】默认以卡片形式产出或修改设定；仅当用户只是讨论、征求意见、解释设定，或需要做选择时才例外（具体路由与格式见「输出要求」）。',
  ]
    .filter(part => part && part.trim())
    .join('\n');
}

const WORK_WORLD: CapabilitySource[] = [
  { kind: 'bookDoc', key: 'work' },
  { kind: 'bookDoc', key: 'world' },
];

export const CAPABILITIES: Capability[] = [
  {
    key: CAPABILITY_CHAT,
    name: '默认对话',
    icon: 'ai',
    kind: 'chat',
    prompt: '',
    output: 'auto',
    sources: [],
  },
  {
    key: CAPABILITY_POLISH,
    name: '润色',
    icon: 'edit',
    kind: 'action',
    prompt: POLISH_PROMPT,
    output: 'text',
    sources: [],
  },
  {
    key: CAPABILITY_SUMMARY,
    name: '生成摘要',
    icon: 'list',
    kind: 'action',
    prompt: SUMMARY_PROMPT,
    output: 'text',
    sources: [{ kind: 'chapter', current: true }],
  },
  {
    key: CAPABILITY_IDEA,
    name: '导向',
    icon: 'idea',
    kind: 'idea',
    prompt: STAGE1_WORK_PROMPT,
    output: 'auto',
    sources: [
      { kind: 'template', key: 'work' },
      { kind: 'template', key: 'character' },
    ],
  },
  {
    key: 'character',
    name: '人物生成',
    icon: 'user',
    kind: 'generator',
    prompt: cardGenPrompt('你是人物设定助手，根据用户方向生成人物卡片。', '人物', 'character'),
    output: 'auto',
    sources: [{ kind: 'template', key: 'character' }, ...WORK_WORLD],
    categoryKey: 'character',
  },
  {
    key: 'place',
    name: '地点生成',
    icon: 'map',
    kind: 'generator',
    prompt: cardGenPrompt('你是地点设定助手，根据用户方向生成地点卡片。', '地点', 'place'),
    output: 'auto',
    sources: [{ kind: 'template', key: 'place' }, ...WORK_WORLD],
    categoryKey: 'place',
  },
  {
    key: 'org',
    name: '组织生成',
    icon: 'landmark',
    kind: 'generator',
    prompt: cardGenPrompt(CARD_GEN_PROMPT, '组织', 'org'),
    output: 'auto',
    sources: [{ kind: 'template', key: 'org' }, ...WORK_WORLD],
    categoryKey: 'org',
  },
  {
    key: 'item',
    name: '物品生成',
    icon: 'sword',
    kind: 'generator',
    prompt: cardGenPrompt(CARD_GEN_PROMPT, '物品', 'item'),
    output: 'auto',
    sources: [{ kind: 'template', key: 'item' }],
    categoryKey: 'item',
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
  return CAPABILITIES.filter(capability => capability.kind === 'action');
}

/** Card generator capabilities, for the category editor / "AI 生成". */
export function listGeneratorCapabilities(): Capability[] {
  return CAPABILITIES.filter(capability => capability.kind === 'generator');
}

/**
 * Capabilities selectable inside an AI-Tab conversation (chat + generators +
 * idea). Excludes editor-only one-shots (polish / summary).
 */
export function listChatCapabilities(): Capability[] {
  return CAPABILITIES.filter(
    capability =>
      capability.kind === 'chat' ||
      capability.kind === 'generator' ||
      capability.kind === 'idea',
  );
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

/** Output-protocol block text for a capability's output type (see SESSION_PROTOCOL). */
export function outputProtocolOf(output: CapabilityOutput): 'text' | 'cards' | 'auto' {
  return output;
}

/** Safe-cast a raw `scene_model_json`-style object to `SceneModelJson`. */
export function normalizeModelOverride(raw: unknown): SceneModelJson {
  return parseSceneModel(typeof raw === 'string' ? raw : JSON.stringify(raw ?? {}));
}
