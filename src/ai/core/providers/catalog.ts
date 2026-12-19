export type ProviderKey = 'deepseek' | 'agnes' | 'custom';

export type ReasoningEffort = 'low' | 'high' | 'max';

export type ExtraBody = {
  top_p?: number;
  /** DeepSeek-style reasoning toggle. */
  thinking?: { type: 'enabled' | 'disabled' };
  reasoning_effort?: ReasoningEffort;
  /** Agnes / Qwen-style thinking toggle (chat_template_kwargs extension). */
  chat_template_kwargs?: { enable_thinking?: boolean };
};

/** The `extra_json` envelope stored on `ai_configs.extra_json`. */
export type ExtraJson = {
  provider?: ProviderKey;
  headers?: Record<string, string>;
  body?: ExtraBody;
};

/** How a provider expresses "thinking / reasoning". */
export type ThinkingField = 'deepseek' | 'chat_template' | 'none';

export type ProviderPreset = {
  key: ProviderKey;
  name: string;
  baseUrl: string;
  /** False for `custom`; presets lock the Base URL field. */
  lockBaseUrl: boolean;
  models: string[];
  /** Whether this provider supports turning thinking on at all. */
  supportsThinking: boolean;
  /** Which request field carries the thinking toggle. */
  thinkingField: ThinkingField;
  /** Whether reasoning effort (low/high/max) is understood. */
  supportsReasoningEffort: boolean;
  /** Whether the provider supports OpenAI-style native function calling. */
  supportsTools: boolean;
};

export const PROVIDERS: ProviderPreset[] = [
  {
    key: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    lockBaseUrl: true,
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    supportsThinking: true,
    thinkingField: 'deepseek',
    supportsReasoningEffort: true,
    supportsTools: true,
  },
  {
    key: 'agnes',
    name: 'Agnes',
    baseUrl: 'https://api.agnes-ai.cn/v1',
    lockBaseUrl: true,
    models: ['agnes-3.0-flash'],
    supportsThinking: true,
    thinkingField: 'chat_template',
    supportsReasoningEffort: false,
    supportsTools: true,
  },
  {
    key: 'custom',
    name: '自定义',
    baseUrl: '',
    lockBaseUrl: false,
    models: [],
    supportsThinking: false,
    thinkingField: 'none',
    supportsReasoningEffort: false,
    supportsTools: false,
  },
];

export function getProvider(key: ProviderKey | null | undefined): ProviderPreset {
  return PROVIDERS.find(provider => provider.key === key) ?? PROVIDERS[PROVIDERS.length - 1];
}

/** Resolve a saved config's provider (explicit `extra.provider`, else by base URL). */
export function providerOf(config: {
  base_url: string;
  extra_json?: string | null;
}): ProviderPreset {
  const key = parseExtra(config.extra_json).provider ?? inferProviderByBaseUrl(config.base_url);
  return getProvider(key);
}

/** Parse a `models_json` string into a clean, de-duplicated model id list. */
export function parseModels(modelsJson: string | null | undefined): string[] {
  if (!modelsJson) {
    return [];
  }
  try {
    const parsed = JSON.parse(modelsJson);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const out: string[] = [];
    for (const entry of parsed) {
      if (typeof entry === 'string' && entry.trim() && !out.includes(entry.trim())) {
        out.push(entry.trim());
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function serializeModels(models: string[]): string {
  const out: string[] = [];
  for (const model of models) {
    const trimmed = model.trim();
    if (trimmed && !out.includes(trimmed)) {
      out.push(trimmed);
    }
  }
  return JSON.stringify(out);
}

/** Selectable models for a provider; falls back to the legacy `model` field. */
export function modelsOf(config: { model?: string; models_json?: string | null }): string[] {
  const models = parseModels(config.models_json);
  if (models.length > 0) {
    return models;
  }
  const legacy = config.model?.trim();
  return legacy ? [legacy] : [];
}

/** Display name for a provider config (custom name, else the preset's name). */
export function providerNameOf(config: {
  name?: string;
  base_url: string;
  extra_json?: string;
}): string {
  const custom = config.name?.trim();
  if (custom) {
    return custom;
  }
  return providerOf(config).name;
}

/** Match a saved/detected Base URL back to one of the locked presets. */
export function inferProviderByBaseUrl(baseUrl: string): ProviderKey {
  const normalized = baseUrl.trim().replace(/\/+$/, '').toLowerCase();
  if (!normalized) {
    return 'custom';
  }
  for (const provider of PROVIDERS) {
    if (provider.lockBaseUrl && provider.baseUrl.toLowerCase() === normalized) {
      return provider.key;
    }
  }
  return 'custom';
}

export const REASONING_EFFORTS: ReasoningEffort[] = ['low', 'high', 'max'];

export function parseReasoningEffort(value: unknown): ReasoningEffort | undefined {
  return value === 'low' || value === 'high' || value === 'max' ? value : undefined;
}

/** Safely parse the `extra_json` string; tolerates `{}` and malformed data. */
export function parseExtra(extraJson: string | null | undefined): ExtraJson {
  if (!extraJson) {
    return {};
  }
  try {
    const parsed = JSON.parse(extraJson) as ExtraJson;
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }
    const out: ExtraJson = {};
    if (parsed.provider === 'deepseek' || parsed.provider === 'agnes' || parsed.provider === 'custom') {
      out.provider = parsed.provider;
    }
    if (parsed.headers && typeof parsed.headers === 'object') {
      out.headers = parsed.headers;
    }
    if (parsed.body && typeof parsed.body === 'object') {
      out.body = parsed.body;
    }
    return out;
  } catch {
    return {};
  }
}

export type ExtraFormInput = {
  provider: ProviderKey;
  topP: string;
};

function parseTopP(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return Math.min(1, Math.max(0, parsed));
}

/**
 * Merge the form's provider-specific settings into the stored `extra_json`,
 * keeping any pre-existing `headers` and unknown body keys (e.g. thinking) intact.
 */
export function mergeExtra(
  base: ExtraJson,
  input: ExtraFormInput,
): ExtraJson {
  const body: ExtraBody = { ...(base.body ?? {}) };

  const topP = parseTopP(input.topP);
  if (topP === undefined) {
    delete body.top_p;
  } else {
    body.top_p = topP;
  }

  const out: ExtraJson = { provider: input.provider };
  if (base.headers && Object.keys(base.headers).length > 0) {
    out.headers = base.headers;
  }
  if (Object.keys(body).length > 0) {
    out.body = body;
  }
  return out;
}

export function serializeExtra(extra: ExtraJson): string {
  return JSON.stringify(extra);
}
