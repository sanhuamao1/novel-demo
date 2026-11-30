export type SceneReasoningEffort = 'low' | 'high' | 'max';

/** The `scenes.scene_model_json` envelope: overrides the provider defaults. */
export type SceneModelJson = {
  /** Provider (`ai_configs.id`) the bound model belongs to. */
  configId?: string;
  /** Bound model id (must exist in the provider's `models_json`). */
  model?: string;
  temperature?: number;
  max_tokens?: number;
  top_p?: number;
  thinking?: { type: 'enabled' | 'disabled' };
  reasoning_effort?: SceneReasoningEffort;
};

export type SceneEditableField =
  | 'name'
  | 'icon'
  | 'system_prompt'
  | 'role'
  | 'scene_model_json'
  | 'context_json';

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseReasoningEffort(value: unknown): SceneReasoningEffort | undefined {
  return value === 'low' || value === 'high' || value === 'max' ? value : undefined;
}

/** Safely parse `scene_model_json`; malformed input becomes `{}`. */
export function parseSceneModel(raw: string | null | undefined): SceneModelJson {
  if (!raw) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object') {
    return {};
  }
  const source = parsed as Record<string, unknown>;
  const out: SceneModelJson = {};
  if (typeof source.configId === 'string' && source.configId.trim()) {
    out.configId = source.configId.trim();
  }
  if (typeof source.model === 'string' && source.model.trim()) {
    out.model = source.model.trim();
  }
  if (isFiniteNumber(source.temperature)) {
    out.temperature = source.temperature;
  }
  if (isFiniteNumber(source.max_tokens)) {
    out.max_tokens = Math.max(1, Math.trunc(source.max_tokens));
  }
  if (isFiniteNumber(source.top_p)) {
    out.top_p = Math.min(1, Math.max(0, source.top_p));
  }
  const thinking = source.thinking as { type?: unknown } | undefined;
  if (thinking && (thinking.type === 'enabled' || thinking.type === 'disabled')) {
    out.thinking = { type: thinking.type };
  }
  const effort = parseReasoningEffort(source.reasoning_effort);
  if (effort) {
    out.reasoning_effort = effort;
  }
  return out;
}

export function serializeSceneModel(value: SceneModelJson): string {
  const out: SceneModelJson = {};
  if (value.configId?.trim()) {
    out.configId = value.configId.trim();
  }
  if (value.model?.trim()) {
    out.model = value.model.trim();
  }
  if (isFiniteNumber(value.temperature)) {
    out.temperature = Math.min(2, Math.max(0, value.temperature));
  }
  if (isFiniteNumber(value.max_tokens)) {
    out.max_tokens = Math.max(1, Math.trunc(value.max_tokens));
  }
  if (isFiniteNumber(value.top_p)) {
    out.top_p = Math.min(1, Math.max(0, value.top_p));
  }
  if (value.thinking) {
    out.thinking = { type: value.thinking.type };
  }
  if (value.reasoning_effort) {
    out.reasoning_effort = value.reasoning_effort;
  }
  return JSON.stringify(out);
}

export function isEmptySceneModel(value: SceneModelJson): boolean {
  return serializeSceneModel(value) === '{}';
}

/**
 * Built-in scenes can edit their system prompt plus the model/parameter
 * overrides (`scene_model_json`) and their "前置环境" selection
 * (`context_json`). Name, icon and output type stay locked. Custom scenes are
 * fully editable; `null` means a new (not-yet-created) scene.
 */
export function canEditSceneField(
  scene: { is_builtin: number } | null | undefined,
  field: SceneEditableField,
): boolean {
  if (!scene) {
    return true;
  }
  if (field === 'system_prompt' || field === 'scene_model_json' || field === 'context_json') {
    return true;
  }
  return scene.is_builtin !== 1;
}

export type ModelConfigLite = {
  id: string;
  model: string;
  models_json: string;
};

export type ModelSessionLite = {
  ai_config_id: string | null;
  model: string | null;
};

export type ModelChoice = { configId: string | null; model: string };

function modelsOf(config: ModelConfigLite): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(config.models_json);
  } catch {
    parsed = null;
  }
  const out: string[] = [];
  if (Array.isArray(parsed)) {
    for (const entry of parsed) {
      if (typeof entry === 'string' && entry.trim() && !out.includes(entry.trim())) {
        out.push(entry.trim());
      }
    }
  }
  if (out.length === 0 && config.model?.trim()) {
    out.push(config.model.trim());
  }
  return out;
}

/**
 * Pure model resolver shared by the runtime and the AI Tab chip:
 *   provider: session binding → scene binding → last used → first provider
 *   model:    session override → scene model → last used (same provider) → first
 * A provider/model that no longer exists is ignored and the next source applies.
 */
export function chooseModel(args: {
  configs: ModelConfigLite[];
  sceneModel?: SceneModelJson | null;
  session?: ModelSessionLite | null;
  lastUsed?: { configId: string; model: string } | null;
}): ModelChoice {
  const { configs, sceneModel, session, lastUsed } = args;
  const byId = (id: string | null | undefined) =>
    id ? configs.find(config => config.id === id) ?? null : null;

  const config =
    byId(session?.ai_config_id) ??
    byId(sceneModel?.configId) ??
    byId(lastUsed?.configId) ??
    configs[0] ??
    null;

  if (!config) {
    return { configId: null, model: '' };
  }

  const models = modelsOf(config);
  const candidate = [
    session?.model?.trim(),
    sceneModel?.model?.trim(),
    lastUsed && lastUsed.configId === config.id ? lastUsed.model.trim() : '',
  ];
  for (const value of candidate) {
    if (value && models.includes(value)) {
      return { configId: config.id, model: value };
    }
  }

  return { configId: config.id, model: models[0] ?? '' };
}
