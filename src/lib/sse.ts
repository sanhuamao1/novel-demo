import EventSource from 'react-native-sse';
import type { AiConfigRow } from '../db/types';
import {
  bodyFor,
  endpointFor,
  extraHeaders,
  headersFor,
  modelsEndpointFor,
  parseModelsResponse,
  type ChatMessage,
} from './aiRequest';

export type { ChatMessage, ChatRole } from './aiRequest';
export { bodyFor, parseModelsResponse } from './aiRequest';

export type ChatConfig = Pick<
  AiConfigRow,
  'base_url' | 'api_key' | 'model' | 'temperature' | 'max_tokens' | 'extra_json'
>;

export type StreamChatArgs = {
  config: ChatConfig;
  messages: ChatMessage[];
  onDelta: (delta: string) => void;
  onDone: () => void;
  onError: (error: Error) => void;
};

export type StreamError = Error & {
  reason?: 'connection' | 'timeout' | 'api';
  xhrStatus?: number;
};

const FIRST_TOKEN_TIMEOUT = 30_000;
const IDLE_TIMEOUT = 60_000;

function makeError(
  message: string,
  reason: StreamError['reason'],
  xhrStatus?: number,
): StreamError {
  const error: StreamError = new Error(message);
  error.reason = reason;
  error.xhrStatus = xhrStatus;
  return error;
}

export function isConnectionError(error: unknown): boolean {
  return error instanceof Error && (error as StreamError).reason === 'connection';
}

/** Streams an OpenAI-compatible chat completion; returns an idempotent abort. */
export function streamChat({
  config,
  messages,
  onDelta,
  onDone,
  onError,
}: StreamChatArgs): () => void {
  let finished = false;
  let firstTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let es: EventSource | null = null;

  const clearTimers = () => {
    if (firstTimer) {
      clearTimeout(firstTimer);
      firstTimer = null;
    }
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const close = () => {
    try {
      es?.close();
    } catch {
      // ignore
    }
  };

  const finish = () => {
    if (finished) {
      return false;
    }
    finished = true;
    clearTimers();
    close();
    return true;
  };

  const fail = (error: StreamError) => {
    if (finish()) {
      onError(error);
    }
  };

  const resetIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
    }
    idleTimer = setTimeout(
      () => fail(makeError('AI 响应超时', 'timeout')),
      IDLE_TIMEOUT,
    );
  };

  let source: EventSource;
  try {
    source = new EventSource(endpointFor(config), {
      method: 'POST',
      headers: headersFor(config),
      body: bodyFor(config, messages, true),
      pollingInterval: 0,
      timeout: 0,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '无法建立连接';
    throw makeError(`AI 请求失败：${message}`, 'connection');
  }
  es = source;

  firstTimer = setTimeout(
    () => fail(makeError('AI 响应超时', 'timeout')),
    FIRST_TOKEN_TIMEOUT,
  );

  source.addEventListener('message', event => {
    if (finished) {
      return;
    }
    if (event.data === '[DONE]') {
      if (finish()) {
        onDone();
      }
      return;
    }
    let delta: unknown;
    try {
      const payload = JSON.parse(event.data ?? '') as {
        choices?: { delta?: { content?: unknown } }[];
      };
      delta = payload?.choices?.[0]?.delta?.content;
    } catch {
      return;
    }
    if (typeof delta === 'string' && delta.length > 0) {
      if (firstTimer) {
        clearTimeout(firstTimer);
        firstTimer = null;
      }
      resetIdle();
      onDelta(delta);
    }
  });

  source.addEventListener('error', event => {
    if (finished) {
      return;
    }
    const status = 'xhrStatus' in event ? event.xhrStatus : undefined;
    const detail = 'message' in event && event.message ? `：${event.message}` : '';
    fail(
      makeError(
        `AI 请求失败${status ? `（HTTP ${status}）` : ''}${detail}`,
        'connection',
        status,
      ),
    );
  });

  return () => {
    finish();
  };
}

/** Non-streaming fallback for endpoints that do not support SSE. */
export async function chatOnce(
  config: ChatConfig,
  messages: ChatMessage[],
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(endpointFor(config), {
      method: 'POST',
      headers: headersFor(config),
      body: bodyFor(config, messages, false),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '网络错误';
    throw makeError(`AI 请求失败：${message}`, 'connection');
  }

  if (!response.ok) {
    throw makeError(`AI 请求失败（HTTP ${response.status}）`, 'connection', response.status);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw makeError('AI 返回格式异常', 'api');
  }
  const content = (data as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]
    ?.message?.content;
  if (typeof content !== 'string') {
    throw makeError('AI 返回格式异常', 'api');
  }
  return content;
}

/** Fetch the provider's model list via `GET /models` (best effort). */
export async function listModels(config: ChatConfig): Promise<string[]> {
  const response = await fetch(modelsEndpointFor(config), {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${config.api_key}`,
      ...extraHeaders(config.extra_json),
    },
  });
  if (!response.ok) {
    throw makeError(`获取模型列表失败（HTTP ${response.status}）`, 'api', response.status);
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw makeError('模型列表格式异常', 'api');
  }
  return parseModelsResponse(data);
}

export async function testConnection(
  config: ChatConfig,
): Promise<{ ok: boolean; message: string }> {
  const base = config.base_url.trim().replace(/\/+$/, '');
  try {
    const response = await fetch(`${base}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.api_key}`,
        ...extraHeaders(config.extra_json),
      },
    });
    if (response.ok) {
      return { ok: true, message: `连接成功 · ${config.model}` };
    }
  } catch {
    // fall through to a minimal chat request
  }

  try {
    await chatOnce(config, [{ role: 'user', content: 'ping' }]);
    return { ok: true, message: `连接成功 · ${config.model}` };
  } catch (error) {
    const raw = error instanceof Error ? error.message : '连接失败';
    const message = raw.replace(/^AI 请求失败/, '连接失败');
    return { ok: false, message };
  }
}
