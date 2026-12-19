import { POLISH_PROMPT, SUMMARY_PROMPT } from '../../../db/prompts';
import { CAPABILITY } from '../../../lib/keys';
import type { SceneModelJson } from '../../core/providers/sceneModel';
/**
 * Built-in capabilities are code constants (never editable rows). A capability
 * defines how to generate (prompt), whether it runs as a tool-using agent or a
 * plain one-shot text action (`kind`), and its default model overrides. It
 * carries NO default associations — the agent retrieves cards on demand.
 *
 *   - agent → conversation/agent loop with retrieval + terminal tools (chat)
 *   - text  → plain streaming text action, no tools (polish / summary)
 *
 * 导向 stages are NOT capabilities anymore: they are plain chat sessions tagged
 * with a `stage_key` and a per-stage instruction (see `ai/prompts/stages`).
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
