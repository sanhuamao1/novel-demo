import type { DB } from '@op-engineering/op-sqlite';
import { listConfigs } from '../db/repos/aiConfigs';
import { getLastUsedModel } from '../db/repos/settings';
import type { AiConfigRow } from '../db/types';
import { parseExtra, serializeExtra, type ExtraBody } from '../lib/aiProviders';
import { modelMaxOutputTokens } from '../lib/modelLimits';
import {
  chooseModel,
  type ModelSessionLite,
  type SceneModelJson,
} from '../lib/sceneModel';
import type { ChatConfig } from '../lib/sse';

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
  if (sceneModel.thinking) {
    body.thinking = sceneModel.thinking;
    if (sceneModel.thinking.type === 'disabled') {
      delete body.reasoning_effort;
    }
  }
  if (sceneModel.reasoning_effort) {
    body.reasoning_effort = sceneModel.reasoning_effort;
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

export type ResolvedProvider = {
  config: AiConfigRow;
  model: string;
  /** Config ready to hand to `streamChat` / `chatOnce`. */
  requestConfig: ChatConfig & { model: string };
};

/**
 * Resolve the provider + model a request should use, applying the scene model
 * override on top of the provider defaults. Shared by the conversation runtime
 * and every one-shot action (polish / summary / idea seeds) so they can never
 * disagree about model selection.
 */
export async function resolveProvider(
  db: DB,
  args: {
    sceneModel?: SceneModelJson | null;
    session?: ModelSessionLite | null;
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
  return {
    config,
    model: choice.model,
    requestConfig: {
      ...applySceneModelOverrides(config, sceneModel, choice.model),
      model: choice.model,
    },
  };
}
