import { parseExtra, type ExtraBody } from '../providers/catalog';

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

/** A function-call the model emitted (OpenAI-compatible shape). */
export type ToolCall = {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
};

/**
 * One chat message. `content` is null for an assistant turn that only carries
 * `tool_calls`; a `tool` turn carries the result and the `tool_call_id` it
 * answers. Plain turns keep a string content (backward compatible).
 */
export type ChatMessage = {
  role: ChatRole;
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
};

/** A tool the model may call. `parameters` is a JSON Schema object. */
export type ChatTool = {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ToolChoice =
  | 'auto'
  | 'none'
  | 'required'
  | { type: 'function'; function: { name: string } };

/** Per-request extras threaded through to the wire body. */
export type ChatRequestExtras = {
  tools?: ChatTool[];
  toolChoice?: ToolChoice;
};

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

/**
 * Merge the provider-specific `extra.body` under the core chat fields. When the
 * caller supplies tools, `tools` + `tool_choice` ride along; `tool_choice`
 * defaults to `auto` so the model decides whether to search.
 */
export function bodyFor(
  config: RequestConfig,
  messages: ChatMessage[],
  stream: boolean,
  extras?: ChatRequestExtras,
): string {
  const extra: ExtraBody = { ...(parseExtra(config.extra_json).body ?? {}) };
  const payload: Record<string, unknown> = {
    ...extra,
    model: config.model,
    stream,
    temperature: config.temperature,
    max_tokens: config.max_tokens,
    messages,
  };
  if (extras?.tools && extras.tools.length > 0) {
    payload.tools = extras.tools;
    payload.tool_choice = extras.toolChoice ?? 'auto';
  }
  return JSON.stringify(payload);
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
