import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../../lib/id';
import { parseModels, serializeModels, type ProviderKey } from '../../ai/core/providers/catalog';
import { modelMaxOutputTokens } from '../../ai/core/providers/modelLimits';
import { nextSort, now, queryAll, queryOne } from '../sql';
import type { AiConfigRow } from '../types';

export type AiConfigInput = {
  /** Provider display name (preset name or custom); not user-edited. */
  name: string;
  base_url: string;
  api_key?: string;
  /** Model list; the first entry is stored as this provider's `model`. */
  models: string[];
  provider?: ProviderKey;
  temperature?: number;
  max_tokens?: number;
  extra_json?: string;
};

export function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export async function listConfigs(db: DB): Promise<AiConfigRow[]> {
  return queryAll<AiConfigRow>(db, 'SELECT * FROM ai_configs ORDER BY sort ASC, created_at ASC');
}

export async function getConfig(db: DB, id: string): Promise<AiConfigRow | null> {
  return queryOne<AiConfigRow>(db, 'SELECT * FROM ai_configs WHERE id = ?', [id]);
}

/** First config by sort (used only when no session/last-used provider is known). */
export async function getFirstConfig(db: DB): Promise<AiConfigRow | null> {
  return queryOne<AiConfigRow>(
    db,
    'SELECT * FROM ai_configs ORDER BY sort ASC, created_at ASC LIMIT 1',
  );
}

/** True when at least one provider has a usable model configured. */
export async function isAiConfigured(db: DB): Promise<boolean> {
  const configs = await listConfigs(db);
  return configs.some(config => parseModels(config.models_json).length > 0);
}

export async function createConfig(db: DB, input: AiConfigInput): Promise<AiConfigRow> {
  const id = makeId();
  const ts = now();
  const sort = await nextSort(db, 'ai_configs', '1 = 1');
  const baseUrl = normalizeBaseUrl(input.base_url);
  const apiKey = input.api_key?.trim() ?? '';
  const temperature = input.temperature ?? 0.8;
  const extraJson = input.extra_json?.trim() ? input.extra_json : '{}';
  const models = input.models.map(model => model.trim()).filter(Boolean);
  const modelsJson = serializeModels(models);
  const model = models[0] ?? '';
  const maxTokens = input.max_tokens ?? modelMaxOutputTokens(model) ?? 8192;

  await db.transaction(async tx => {
    await tx.execute(
      `INSERT INTO ai_configs
         (id, name, base_url, api_key, model, models_json, temperature, max_tokens, extra_json,
          sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.name.trim() || '未命名厂商',
        baseUrl,
        apiKey,
        model,
        modelsJson,
        temperature,
        maxTokens,
        extraJson,
        sort,
        ts,
        ts,
      ],
    );
  });

  return {
    id,
    name: input.name.trim() || '未命名厂商',
    base_url: baseUrl,
    api_key: apiKey,
    model,
    models_json: modelsJson,
    temperature,
    max_tokens: maxTokens,
    extra_json: extraJson,
    sort,
    created_at: ts,
    updated_at: ts,
  };
}

export async function updateConfig(
  db: DB,
  id: string,
  input: AiConfigInput,
): Promise<void> {
  const baseUrl = normalizeBaseUrl(input.base_url);
  const extraJson = input.extra_json?.trim() ? input.extra_json : '{}';
  const models = input.models.map(model => model.trim()).filter(Boolean);
  const modelsJson = serializeModels(models);
  const model = models[0] ?? '';
  await db.execute(
    `UPDATE ai_configs
        SET name = ?, base_url = ?, api_key = ?, model = ?, models_json = ?,
            temperature = ?, max_tokens = ?, extra_json = ?, updated_at = ?
      WHERE id = ?`,
    [
      input.name.trim() || '未命名厂商',
      baseUrl,
      input.api_key?.trim() ?? '',
      model,
      modelsJson,
      input.temperature ?? 0.8,
      input.max_tokens ?? modelMaxOutputTokens(model) ?? 8192,
      extraJson,
      now(),
      id,
    ],
  );
}

export async function deleteConfig(db: DB, id: string): Promise<void> {
  await db.execute('DELETE FROM ai_configs WHERE id = ?', [id]);
}
