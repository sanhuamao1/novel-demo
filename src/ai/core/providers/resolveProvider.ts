import type { DB } from '@op-engineering/op-sqlite';
import { listConfigs } from '../../../db/repos/aiConfigs';
import { getLastUsedModel } from '../../../db/repos/settings';
import type { AiConfigRow } from '../../../db/types';
import {
  parseExtra,
  providerOf,
  serializeExtra,
  type ExtraBody,
  type ProviderPreset,
} from './catalog';
import { modelMaxOutputTokens } from './modelLimits';
import {
  chooseModel,
  type ModelSessionLite,
  type SceneModelJson,
} from './sceneModel';
import type { ChatConfig } from '../transport/sse';

export const NO_MODEL_ERROR = '请先在设置 · AI 配置里添加模型';

/**
 * Overlay a model override on the provider defaults. `model` is the actually
 * selected model, used to look up its built-in output ceiling, which is
 * authoritative over any configured `max_tokens`.
 */
export function applySceneModelOverrides(
  config: AiConfigRow,
  sceneModel: SceneModelJson,
  model?: string,
): AiConfigRow {
  const builtinMax = modelMaxOutputTokens(model ?? config.model);
  if (Object.keys(sceneModel).length === 0 && builtinMax === undefined) {
    return config;
  }
  const extra = parseExtra(config.extra_json);
  const body: ExtraBody = { ...(extra.body ?? {}) };
  if (sceneModel.top_p !== undefined) {
    body.top_p = sceneModel.top_p;
  }
  const nextExtra = { ...extra };
  if (Object.keys(body).length > 0) {
    nextExtra.body = body;
  } else {
    delete nextExtra.body;
  }
  return {
    ...config,
    temperature: sceneModel.temperature ?? config.temperature,
    max_tokens: builtinMax ?? sceneModel.max_tokens ?? config.max_tokens,
    extra_json: serializeExtra(nextExtra),
  };
}

/**
 * Apply the AI Tab's global thinking toggle to a request. Only providers whose
 * `thinkingField` is set react; others are left untouched. DeepSeek uses
 * `thinking` + `reasoning_effort`, Agnes/Qwen use `chat_template_kwargs`.
 */
export function applyThinking(
  config: AiConfigRow,
  enabled: boolean,
  provider: ProviderPreset = providerOf(config),
): AiConfigRow {
  if (!enabled || !provider.supportsThinking || provider.thinkingField === 'none') {
    return config;
  }
  const extra = parseExtra(config.extra_json);
  const body: ExtraBody = { ...(extra.body ?? {}) };
  if (provider.thinkingField === 'deepseek') {
    body.thinking = { type: 'enabled' };
    if (provider.supportsReasoningEffort) {
      body.reasoning_effort = 'high';
    }
  } else if (provider.thinkingField === 'chat_template') {
    body.chat_template_kwargs = { ...(body.chat_template_kwargs ?? {}), enable_thinking: true };
  }
  return { ...config, extra_json: serializeExtra({ ...extra, body }) };
}

export type ResolvedProvider = {
  config: AiConfigRow;
  model: string;
  /** Whether the resolved provider supports native tools. */
  supportsTools: boolean;
  /** Whether the resolved provider supports turning thinking on. */
  supportsThinking: boolean;
  /** Config ready to hand to `streamChat` / `chatOnce`. */
  requestConfig: ChatConfig & { model: string };
};

/**
 * Resolve the provider + model a request should use, applying the scene model
 * override and the optional thinking toggle on top of the provider defaults.
 * Shared by the conversation runtime and every one-shot action so they can
 * never disagree about model selection.
 */
export async function resolveProvider(
  db: DB,
  args: {
    sceneModel?: SceneModelJson | null;
    session?: ModelSessionLite | null;
    /** Global thinking toggle (from the AI Tab). */
    thinking?: boolean;
  } = {},
): Promise<ResolvedProvider> {
  const configs = await listConfigs(db);
  const lastUsed = await getLastUsedModel(db);
  const sceneModel = args.sceneModel ?? {};
  const choice = chooseModel({
    configs,
    sceneModel,
    session: args.session ?? null,
    lastUsed,
  });
  const config = choice.configId
    ? configs.find(row => row.id === choice.configId) ?? null
    : null;
  if (!config || !choice.model) {
    throw new Error(NO_MODEL_ERROR);
  }
  const provider = providerOf(config);
  const withModel = {
    ...applySceneModelOverrides(config, sceneModel, choice.model),
    model: choice.model,
  };
  const withThinking = applyThinking(withModel, args.thinking === true, provider);
  return {
    config,
    model: choice.model,
    supportsTools: provider.supportsTools,
    supportsThinking: provider.supportsThinking,
    requestConfig: withThinking,
  };
}
