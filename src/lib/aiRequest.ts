import { parseExtra, type ExtraBody } from './aiProviders';

export type ChatRole = 'system' | 'user' | 'assistant';
export type ChatMessage = { role: ChatRole; content: string };

export type RequestConfig = {
  base_url: string;
  api_key: string;
  model: string;
  temperature: number;
  max_tokens: number;
  extra_json: string;
};

export function endpointFor(config: Pick<RequestConfig, 'base_url'>): string {
  return `${config.base_url.trim().replace(/\/+$/, '')}/chat/completions`;
}

export function modelsEndpointFor(config: Pick<RequestConfig, 'base_url'>): string {
  return `${config.base_url.trim().replace(/\/+$/, '')}/models`;
}

export function extraHeaders(extraJson: string): Record<string, string> {
  const headers = parseExtra(extraJson).headers;
  if (!headers) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

export function headersFor(config: RequestConfig): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.api_key}`,
    ...extraHeaders(config.extra_json),
  };
}

/** Merge the provider-specific `extra.body` under the core chat fields. */
export function bodyFor(
  config: RequestConfig,
  messages: ChatMessage[],
  stream: boolean,
): string {
  const extra: ExtraBody = { ...(parseExtra(config.extra_json).body ?? {}) };
  return JSON.stringify({
    ...extra,
    model: config.model,
    stream,
    temperature: config.temperature,
    max_tokens: config.max_tokens,
    messages,
  });
}

export function parseModelsResponse(data: unknown): string[] {
  const source = (data as { data?: unknown })?.data;
  if (!Array.isArray(source)) {
    return [];
  }
  const ids: string[] = [];
  for (const entry of source) {
    const id = (entry as { id?: unknown })?.id ?? (entry as { name?: unknown })?.name;
    if (typeof id === 'string' && id.trim() && !ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}
