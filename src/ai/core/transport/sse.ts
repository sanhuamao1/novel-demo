import type { AiConfigRow } from '../../../db/types';
import {
  bodyFor,
  endpointFor,
  extraHeaders,
  headersFor,
  modelsEndpointFor,
  parseModelsResponse,
  type ChatMessage,
  type ChatTool,
  type RequestConfig,
  type ToolCall,
  type ToolChoice,
} from '../protocol/aiRequest';

export type { ChatMessage, ChatRole, ChatTool, ToolCall, ToolChoice } from '../protocol/aiRequest';
export { bodyFor, parseModelsResponse } from '../protocol/aiRequest';

/** Optional observability adapter. Transport remains independent of the debug implementation. */
export type WireObserver = {
  recordRequest: (input: Record<string, unknown>) => number;
  recordResponse: (requestId: number, input: Record<string, unknown>) => void;
};
let wireObserver: WireObserver | null = null;
export function setWireObserver(observer: WireObserver | null): void {
  wireObserver = observer;
}

export type ChatConfig = Pick<
  AiConfigRow,
  'base_url' | 'api_key' | 'model' | 'temperature' | 'max_tokens' | 'extra_json'
>;

/** Full result of a (streamed or one-shot) completion. */
export type ChatResult = {
  /** Final assistant text (may be '' when the turn was purely tool calls). */
  content: string;
  /** Reasoning / thinking text streamed separately by the provider. */
  reasoning: string;
  /** Function calls the model asked for (empty when none). */
  toolCalls: ToolCall[];
  /** `finish_reason` of the final chunk (e.g. `stop`, `tool_calls`). */
  finishReason: string | null;
};

export type StreamChatArgs = {
  config: ChatConfig;
  messages: ChatMessage[];
  /** Native tools; when present the wire body carries `tools` + `tool_choice`. */
  tools?: ChatTool[];
  toolChoice?: ToolChoice;
  /** Optional wire-capture scope (developer inspector); omitted = not logged. */
  wire?: { sessionId: string };
  onDelta: (delta: string) => void;
  /** Streaming reasoning/thinking text (DeepSeek `reasoning_content` etc.). */
  onReasoning?: (delta: string) => void;
  /**
   * Called with the (possibly partial) function-name fragment as a tool call
   * streams in. Names arrive incrementally, so callers should prefix-match to
   * detect a tool (e.g. `emit_cards`) as early as possible.
   */
  onToolCallName?: (nameFragment: string) => void;
  onDone: (result: ChatResult) => void;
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

function findEventSeparator(
  text: string,
  from = 0,
): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const sep of EVENT_SEPARATORS) {
    const index = text.indexOf(sep, from);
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

type DeltaToolCall = {
  index?: number;
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
};

type DeltaPayload = {
  content?: string;
  reasoning?: string;
  toolCalls: DeltaToolCall[];
  finishReason: string | null;
};

/** Parse one SSE `data:` payload into its text/reasoning/tool-call pieces. */
function deltaFromData(data: string): DeltaPayload | null {
  try {
    const payload = JSON.parse(data) as {
      choices?: {
        delta?: {
          content?: unknown;
          reasoning_content?: unknown;
          reasoning?: unknown;
          tool_calls?: unknown;
        };
        finish_reason?: unknown;
      }[];
    };
    const choice = payload?.choices?.[0];
    if (!choice) {
      return null;
    }
    const delta = choice.delta ?? {};
    const content =
      typeof delta.content === 'string' ? delta.content : '';
    const reasoningRaw = delta.reasoning_content ?? delta.reasoning;
    const reasoning = typeof reasoningRaw === 'string' ? reasoningRaw : '';
    const toolCalls = Array.isArray(delta.tool_calls)
      ? (delta.tool_calls as DeltaToolCall[])
      : [];
    const finishReason =
      typeof choice.finish_reason === 'string' ? choice.finish_reason : null;
    return { content, reasoning, toolCalls, finishReason };
  } catch {
    return null;
  }
}

/** Extract legacy `choices[0].delta.content` only (used for tail recovery). */
function contentFromData(data: string): string | null {
  const delta = deltaFromData(data);
  return delta && delta.content ? delta.content : null;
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

/** Rebuild the full assistant text from an entire SSE body. */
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

/** Rebuild any tool calls present in an entire SSE body (tail recovery). */
function recoverToolCalls(text: string): ToolCall[] {
  const acc = new ToolCallAccumulator();
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) {
      continue;
    }
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') {
      continue;
    }
    const delta = deltaFromData(data);
    if (delta && delta.toolCalls.length > 0) {
      acc.add(delta.toolCalls);
    }
  }
  return acc.finish();
}

/** Accumulates streaming tool-call fragments by index into whole calls. */
class ToolCallAccumulator {
  private byIndex = new Map<number, { id: string; name: string; args: string }>();

  add(fragments: DeltaToolCall[]): void {
    for (const fragment of fragments) {
      const index = typeof fragment.index === 'number' ? fragment.index : 0;
      const entry = this.byIndex.get(index) ?? { id: '', name: '', args: '' };
      if (typeof fragment.id === 'string' && fragment.id) {
        entry.id = fragment.id;
      }
      if (fragment.function?.name) {
        entry.name += fragment.function.name;
      }
      if (typeof fragment.function?.arguments === 'string') {
        entry.args += fragment.function.arguments;
      }
      this.byIndex.set(index, entry);
    }
  }

  finish(): ToolCall[] {
    return Array.from(this.byIndex.entries())
      .sort((a, b) => a[0] - b[0])
      .filter(([, entry]) => entry.name)
      .map(([index, entry]) => ({
        id: entry.id || `call_${index}`,
        type: 'function' as const,
        function: { name: entry.name, arguments: entry.args },
      }));
  }
}

/**
 * Streams an OpenAI-compatible chat completion over XHR, parsing SSE frames
 * ourselves. Handles text deltas plus provider reasoning (`reasoning_content`)
 * and native tool-call fragments. On completion the full response body is
 * re-parsed so text and tool calls are always complete (incremental chunks are
 * only for live UX). Returns an idempotent abort.
 */
export function streamChat({
  config,
  messages,
  tools,
  toolChoice,
  wire,
  onDelta,
  onReasoning,
  onToolCallName,
  onDone,
  onError,
}: StreamChatArgs): () => void {
  let finished = false;
  let firstTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let xhr: XMLHttpRequest | null = null;
  let requestId = -1;
  const startedAt = Date.now();

  let processed = 0; // chars of responseText already pulled
  let pending = ''; // unconsumed text (may hold a partial event)
  let pendingStart = 0; // cursor into `pending` already consumed
  let emitted = ''; // content already delivered via onDelta
  let reasoned = ''; // reasoning already delivered via onReasoning
  let sawDone = false;
  let finishReason: string | null = null;
  const toolAcc = new ToolCallAccumulator();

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
      if (requestId >= 0) {
        wireObserver?.recordResponse(requestId, {
          raw: xhr?.responseText ?? '',
          status: error.xhrStatus ?? (xhr?.status || null),
          ms: Date.now() - startedAt,
          result: null,
          error: error.message,
        });
      }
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
  // (`: ping`), role-only/usage chunks and reasoning chunks.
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

  const emitReasoning = (delta: string) => {
    if (delta.length === 0 || !onReasoning) {
      return;
    }
    touch();
    reasoned += delta;
    onReasoning(delta);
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
    const delta = deltaFromData(trimmed);
    if (!delta) {
      return;
    }
    if (delta.finishReason) {
      finishReason = delta.finishReason;
    }
    if (delta.content) {
      emitDelta(delta.content);
    }
    if (delta.reasoning) {
      emitReasoning(delta.reasoning);
    }
    if (delta.toolCalls.length > 0) {
      touch();
      toolAcc.add(delta.toolCalls);
      if (onToolCallName) {
        for (const fragment of delta.toolCalls) {
          const name = fragment.function?.name;
          if (name) {
            onToolCallName(name);
          }
        }
      }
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

  const drain = () => {
    let match = findEventSeparator(pending, pendingStart);
    while (match !== null && !sawDone) {
      const block = pending.slice(pendingStart, match.index);
      pendingStart = match.index + match.length;
      consumeBlock(block);
      match = findEventSeparator(pending, pendingStart);
    }
    // Compact once per pull instead of re-slicing the whole remainder for
    // every event (O(k²) copies when many events arrive in one chunk).
    if (pendingStart > 0) {
      pending = pending.slice(pendingStart);
      pendingStart = 0;
    }
  };

  const pull = () => {
    if (finished || !xhr) {
      return;
    }
    const text = xhr.responseText ?? '';
    if (text.length > processed) {
      // Any new bytes prove the stream is still alive — even if they haven't
      // formed a complete SSE event yet (slow / chunked / merged tool-call
      // JSON can sit in `pending` for a long time). Reset the idle timer here
      // so a still-arriving stream is never mistaken for a stalled one.
      touch();
      pending += text.slice(processed);
      processed = text.length;
      drain();
    }
    if (sawDone) {
      finishTail();
    }
  };

  const buildResult = (): ChatResult => {
    // Prefer incremental tool calls; fall back to a body scan only when the
    // stream ended without [DONE] (a clean [DONE] means every frame was parsed).
    let toolCalls = toolAcc.finish();
    if (toolCalls.length === 0 && !sawDone) {
      toolCalls = recoverToolCalls(xhr?.responseText ?? '');
    }
    return {
      content: emitted,
      reasoning: reasoned,
      toolCalls,
      finishReason,
    };
  };

  // Append any trailing partial event, then recover the full text from the raw
  // body so a dropped tail is never lost.
  const finishTail = () => {
    const trailing = pending.slice(pendingStart).trim();
    pending = '';
    pendingStart = 0;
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
    // With a clean [DONE] every frame was already parsed incrementally; only
    // rebuild from the raw body when the stream ended without it (lossy tail).
    if (!sawDone) {
      const full = recoverFullContent(xhr?.responseText ?? '');
      if (full.length > emitted.length && full.startsWith(emitted)) {
        const tail = full.slice(emitted.length);
        emitted = full;
        onDelta(tail);
      }
    }
    const result = buildResult();
    if (finish()) {
      if (requestId >= 0) {
        wireObserver?.recordResponse(requestId, {
          raw: xhr?.responseText ?? '',
          status: xhr?.status ?? null,
          ms: Date.now() - startedAt,
          result,
          error: null,
        });
      }
      onDone(result);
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
      // A pure tool-call turn has no text; only fail when neither text nor a
      // tool call arrived.
      if (emitted.length > 0 || sawDone || toolAcc.finish().length > 0) {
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
    const body = bodyFor(
      config,
      messages,
      true,
      tools && tools.length > 0 ? { tools, toolChoice } : undefined,
    );
    if (wire) {
      requestId = wireObserver?.recordRequest({
        sessionId: wire.sessionId,
        url: endpointFor(config),
        headers: headersFor(config),
        body,
        toolsEnabled: !!(tools && tools.length > 0),
      }) ?? -1;
    }
    xhr.send(body);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '无法建立连接';
    const failure = makeError(`AI 请求失败：${detail}`, 'connection');
    if (requestId >= 0) {
      wireObserver?.recordResponse(requestId, {
        raw: '',
        status: null,
        ms: Date.now() - startedAt,
        result: null,
        error: failure.message,
      });
    }
    throw failure;
  }

  firstTimer = setTimeout(() => fail(makeError('AI 响应超时', 'timeout')), FIRST_TOKEN_TIMEOUT);

  return () => {
    finish();
  };
}

/** Non-streaming completion. Returns the full message (text + tool calls). */
export async function chatOnce(
  config: RequestConfig,
  messages: ChatMessage[],
  extras?: { tools?: ChatTool[]; toolChoice?: ToolChoice; wire?: { sessionId: string }; signal?: AbortSignal },
): Promise<ChatResult> {
  const startedAt = Date.now();
  const body = bodyFor(config, messages, false, extras);
  let requestId = -1;
  if (extras?.wire) {
    requestId = wireObserver?.recordRequest({
      sessionId: extras.wire.sessionId,
      url: endpointFor(config),
      headers: headersFor(config),
      body,
      toolsEnabled: !!(extras.tools && extras.tools.length > 0),
    }) ?? -1;
  }

  const recordError = (error: Error, status: number | null, raw: string) => {
    if (requestId >= 0) {
      wireObserver?.recordResponse(requestId, {
        raw,
        status,
        ms: Date.now() - startedAt,
        result: null,
        error: error.message,
      });
    }
    return error;
  };

  let response: Response;
  try {
    response = await fetch(endpointFor(config), {
      method: 'POST',
      headers: headersFor(config),
      body,
      signal: extras?.signal,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : '网络错误';
    throw recordError(makeError(`AI 请求失败：${message}`, 'connection'), null, '');
  }

  let raw = '';
  try {
    raw = await response.text();
  } catch {
    raw = '';
  }

  if (!response.ok) {
    throw recordError(
      makeError(`AI 请求失败（HTTP ${response.status}）`, 'connection', response.status),
      response.status,
      raw,
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw recordError(makeError('AI 返回格式异常', 'api'), response.status, raw);
  }
  const choice = (data as {
    choices?: {
      message?: { content?: unknown; reasoning_content?: unknown; tool_calls?: unknown };
      finish_reason?: unknown;
    }[];
  })?.choices?.[0];
  const message = choice?.message;
  if (!message) {
    throw recordError(makeError('AI 返回格式异常', 'api'), response.status, raw);
  }
  const content = typeof message.content === 'string' ? message.content : '';
  const reasoningRaw = message.reasoning_content;
  const reasoning = typeof reasoningRaw === 'string' ? reasoningRaw : '';
  const rawCalls = Array.isArray(message.tool_calls) ? (message.tool_calls as DeltaToolCall[]) : [];
  const toolCalls: ToolCall[] = rawCalls
    .filter(call => call.function?.name)
    .map((call, index) => ({
      id: call.id || `call_${index}`,
      type: 'function' as const,
      function: { name: call.function?.name ?? '', arguments: call.function?.arguments ?? '' },
    }));
  const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : null;
  if (content === '' && toolCalls.length === 0) {
    throw recordError(makeError('AI 返回格式异常', 'api'), response.status, raw);
  }
  if (requestId >= 0) {
    wireObserver?.recordResponse(requestId, {
      raw,
      status: response.status,
      ms: Date.now() - startedAt,
      result: { content, reasoning, toolCalls, finishReason },
      error: null,
    });
  }
  return { content, reasoning, toolCalls, finishReason };
}

/** Best-effort model list via `GET /models`. */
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
