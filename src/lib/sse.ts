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

/**
 * SSE events may be delimited by CRLF (sse-starlette / FastAPI default `\r\n`),
 * bare LF, or bare CR. Match the earliest separator that appears.
 */
const EVENT_SEPARATORS = ['\r\n\r\n', '\n\n', '\r\r'] as const;
const LINE_SEPARATOR = /\r\n|\r|\n/;

function findEventSeparator(text: string): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const sep of EVENT_SEPARATORS) {
    const index = text.indexOf(sep);
    if (index !== -1 && (best === null || index < best.index)) {
      best = { index, length: sep.length };
    }
  }
  return best;
}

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

/** Extract `choices[0].delta.content` from one SSE `data:` payload. */
function contentFromData(data: string): string | null {
  try {
    const payload = JSON.parse(data) as { choices?: { delta?: { content?: unknown } }[] };
    const content = payload?.choices?.[0]?.delta?.content;
    return typeof content === 'string' ? content : null;
  } catch {
    return null;
  }
}

/** Extract a human message from an API error body, if present. */
function errorMessageFromBody(body: string): string | null {
  const text = (body ?? '').trim();
  if (!text) {
    return null;
  }
  try {
    const data = JSON.parse(text) as { error?: { message?: unknown } | string; message?: unknown };
    if (data && typeof data === 'object') {
      if (typeof data.error === 'string' && data.error.trim()) {
        return data.error.trim();
      }
      if (data.error && typeof data.error === 'object' && typeof data.error.message === 'string') {
        return data.error.message.trim();
      }
      if (typeof data.message === 'string' && data.message.trim()) {
        return data.message.trim();
      }
    }
  } catch {
    // not JSON — fall through
  }
  return null;
}

/**
 * Rebuild the full assistant text from an entire SSE body. Used at stream end so
 * a dropped tail in incremental delivery is recovered from the raw response.
 */
function recoverFullContent(text: string): string {
  let out = '';
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) {
      continue;
    }
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') {
      continue;
    }
    const content = contentFromData(data);
    if (content) {
      out += content;
    }
  }
  return out;
}

/**
 * Streams an OpenAI-compatible chat completion over XHR, parsing SSE frames
 * ourselves. On completion the full response body is re-parsed so the final
 * content is always complete (the incremental chunks are only for live UX).
 * Returns an idempotent abort.
 */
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
  let xhr: XMLHttpRequest | null = null;

  let processed = 0; // chars of responseText already pulled
  let pending = ''; // unconsumed text (may hold a partial event)
  let emitted = ''; // content already delivered via onDelta
  let sawDone = false;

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

  const finish = (): boolean => {
    if (finished) {
      return false;
    }
    finished = true;
    clearTimers();
    try {
      xhr?.abort();
    } catch {
      // ignore
    }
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
    idleTimer = setTimeout(() => fail(makeError('AI 响应超时', 'timeout')), IDLE_TIMEOUT);
  };

  // Any complete SSE event means the stream is alive — including heartbeats
  // (`: ping`), role-only/usage chunks and reasoning chunks. Clear the
  // first-token timer and reset the idle timer on that signal alone, so a slow
  // model (or a chatty heartbeat before the first token) is never mistaken for
  // a dead connection.
  const touch = () => {
    if (firstTimer) {
      clearTimeout(firstTimer);
      firstTimer = null;
    }
    resetIdle();
  };

  const emitDelta = (delta: string) => {
    if (delta.length === 0) {
      return;
    }
    touch();
    emitted += delta;
    onDelta(delta);
  };

  const handleData = (data: string) => {
    const trimmed = data.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed === '[DONE]') {
      sawDone = true;
      return;
    }
    const content = contentFromData(trimmed);
    if (content) {
      emitDelta(content);
    }
  };

  // Consume one complete SSE block: any event (even a `: ping` heartbeat with no
  // `data:` line) proves the stream is alive, so `touch()` fires unconditionally.
  const consumeBlock = (block: string) => {
    touch();
    const dataLines: string[] = [];
    for (const line of block.split(LINE_SEPARATOR)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data:')) {
        dataLines.push(trimmed.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0) {
      handleData(dataLines.join('\n'));
    }
  };

  // Consume every complete SSE event currently in `pending`, regardless of
  // whether the server delimits with `\r\n\r\n`, `\n\n`, or `\r\r`.
  const drain = () => {
    let match = findEventSeparator(pending);
    while (match !== null && !sawDone) {
      const block = pending.slice(0, match.index);
      pending = pending.slice(match.index + match.length);
      consumeBlock(block);
      match = findEventSeparator(pending);
    }
  };

  // Pull any newly received response text and process complete events.
  const pull = () => {
    if (finished || !xhr) {
      return;
    }
    const text = xhr.responseText ?? '';
    if (text.length > processed) {
      pending += text.slice(processed);
      processed = text.length;
      drain();
    }
    if (sawDone) {
      finishTail();
    }
  };

  // Append any trailing partial event, then recover the full text from the raw
  // body so a dropped tail is never lost.
  const finishTail = () => {
    const trailing = pending.trim();
    pending = '';
    if (trailing && !sawDone) {
      const dataLines: string[] = [];
      for (const line of trailing.split(LINE_SEPARATOR)) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data:')) {
          dataLines.push(trimmed.slice(5).trimStart());
        }
      }
      if (dataLines.length > 0) {
        handleData(dataLines.join('\n'));
      }
    }
    const full = recoverFullContent(xhr?.responseText ?? '');
    if (full.length > emitted.length && full.startsWith(emitted)) {
      const tail = full.slice(emitted.length);
      emitted = full;
      onDelta(tail);
    }
    if (finish()) {
      onDone();
    }
  };

  xhr = new XMLHttpRequest();
  xhr.open('POST', endpointFor(config), true);
  const headers = headersFor(config);
  xhr.setRequestHeader('Accept', 'text/event-stream');
  for (const [key, value] of Object.entries(headers)) {
    xhr.setRequestHeader(key, value);
  }
  xhr.timeout = 0;

  xhr.onreadystatechange = () => {
    if (finished || !xhr) {
      return;
    }
    const status = xhr.status;
    const httpError = status !== 0 && (status < 200 || status >= 400);
    if (xhr.readyState >= 2 && httpError) {
      // Surface the provider's own message (e.g. rate-limit / quota) when present.
      const detail = errorMessageFromBody(xhr.responseText ?? '');
      fail(
        makeError(
          detail ? `AI 请求失败（HTTP ${status}）：${detail}` : `AI 请求失败（HTTP ${status}）`,
          'connection',
          status,
        ),
      );
      return;
    }
    if (xhr.readyState >= 3) {
      pull();
    }
    if (xhr.readyState === 4 && !finished) {
      if (emitted.length > 0 || sawDone) {
        finishTail();
      } else {
        const detail = errorMessageFromBody(xhr.responseText ?? '');
        fail(makeError(detail ? `AI 未返回内容：${detail}` : 'AI 连接中断，未收到内容', 'connection'));
      }
    }
  };

  xhr.onerror = () => fail(makeError('AI 请求失败：网络错误', 'connection'));
  xhr.ontimeout = () => fail(makeError('AI 响应超时', 'timeout'));

  try {
    xhr.send(bodyFor(config, messages, true));
  } catch (error) {
    const detail = error instanceof Error ? error.message : '无法建立连接';
    throw makeError(`AI 请求失败：${detail}`, 'connection');
  }

  firstTimer = setTimeout(() => fail(makeError('AI 响应超时', 'timeout')), FIRST_TOKEN_TIMEOUT);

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
