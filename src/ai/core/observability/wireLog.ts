import { setWireObserver } from '../transport/sse';
/**
 * In-memory capture of the raw AI wire traffic (request body + response), used
 * by the developer "请求检查器" screen to show EXACTLY what the real sending
 * pipeline produced — no UI rendering, no re-assembly.
 *
 * The log is OFF by default: every helper becomes a no-op until `enable()` is
 * called, so normal app runs and tests pay nothing. `disable()` also drops any
 * buffered entries.
 *
 * Transport is instrumented through an optional observer registration; transport
 * itself does not import this debug implementation.
 */

export type WireToolCall = {
  id: string;
  type: string;
  function: { name: string; arguments: string };
};

export type WireResult = {
  content: string;
  reasoning: string;
  toolCalls: WireToolCall[];
  finishReason: string | null;
};

export type WireMeta = {
  model?: unknown;
  temperature?: unknown;
  max_tokens?: unknown;
  tool_choice?: unknown;
  stream?: unknown;
};

export type WireMessage = { role?: unknown; content?: unknown; [key: string]: unknown };

export type WireRequest = {
  /** Monotonic id, usable as a stable diff key. */
  id: number;
  sessionId: string;
  /** 1-based turn number within the session (each user send = one turn). */
  turn: number;
  /** 1-based model call within the turn (agent loop may call several times). */
  step: number;
  createdAt: number;
  url: string;
  /** Header map with secrets masked (Authorization / keys). */
  headers: Record<string, string>;
  /** The literal JSON string handed to the transport. */
  body: string;
  /** Convenience parses of `body` (best-effort; empty on malformed input). */
  messages: WireMessage[];
  tools: unknown[] | null;
  meta: WireMeta;
  /** Whether this step offered tools (false = forced final / no-tools turn). */
  toolsEnabled: boolean;
};

export type WireResponse = {
  /** Raw transport text (SSE body or one-shot JSON). */
  raw: string;
  status: number | null;
  ms: number;
  /** Parsed pieces; null when the call failed before producing a result. */
  result: WireResult | null;
  error: string | null;
};

export type WireEntry = WireRequest & { response?: WireResponse };

type Listener = () => void;

let enabled = false;
let entries: WireEntry[] = [];
const listeners = new Set<Listener>();
const turnCounters = new Map<string, number>();
const activeTurn = new Map<string, number>();
/** Per-session step counter, reset on each `beginTurn`. */
const stepCounters = new Map<string, number>();
let nextId = 1;

export function enable(): void {
  enabled = true;
}

export function disable(): void {
  enabled = false;
  entries = [];
  turnCounters.clear();
  activeTurn.clear();
  stepCounters.clear();
  notify();
}

export function isEnabled(): boolean {
  return enabled;
}

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

/** Start a new turn (one user send). Increments the turn counter + resets steps. */
export function beginTurn(sessionId: string): void {
  if (!enabled) {
    return;
  }
  const turn = (turnCounters.get(sessionId) ?? 0) + 1;
  turnCounters.set(sessionId, turn);
  activeTurn.set(sessionId, turn);
  stepCounters.set(sessionId, 0);
}

/** End the active turn; later requests (should be none) fall back to the last turn. */
export function endTurn(sessionId: string): void {
  if (!enabled) {
    return;
  }
  activeTurn.delete(sessionId);
}

const SECRET_KEY = /authorization|api[-_]?key|token|secret/i;

/** Mask secret headers so the inspector never shows a usable key. */
export function maskHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (SECRET_KEY.test(key)) {
      out[key] = typeof value === 'string' && value ? `${value.slice(0, 4)}…（已隐藏）` : '（已隐藏）';
    } else {
      out[key] = value;
    }
  }
  return out;
}

function parseBody(body: string): Pick<WireRequest, 'messages' | 'tools' | 'meta'> {
  try {
    const obj = JSON.parse(body) as Record<string, unknown>;
    return {
      messages: Array.isArray(obj.messages) ? (obj.messages as WireMessage[]) : [],
      tools: Array.isArray(obj.tools) ? (obj.tools as unknown[]) : null,
      meta: {
        model: obj.model,
        temperature: obj.temperature,
        max_tokens: obj.max_tokens,
        tool_choice: obj.tool_choice,
        stream: obj.stream,
      },
    };
  } catch {
    return { messages: [], tools: null, meta: {} };
  }
}

export type RecordRequestArgs = {
  sessionId: string;
  url: string;
  headers: Record<string, string>;
  body: string;
  toolsEnabled: boolean;
};

/** Record an outgoing request; returns its id (or -1 when logging is disabled). */
export function recordRequest(args: RecordRequestArgs): number {
  if (!enabled) {
    return -1;
  }
  const step = (stepCounters.get(args.sessionId) ?? 0) + 1;
  stepCounters.set(args.sessionId, step);
  const parsed = parseBody(args.body);
  const entry: WireEntry = {
    id: nextId++,
    sessionId: args.sessionId,
    turn: activeTurn.get(args.sessionId) ?? turnCounters.get(args.sessionId) ?? 1,
    step,
    createdAt: Date.now(),
    url: args.url,
    headers: maskHeaders(args.headers),
    body: args.body,
    messages: parsed.messages,
    tools: parsed.tools,
    meta: parsed.meta,
    toolsEnabled: args.toolsEnabled,
  };
  entries = [...entries, entry];
  notify();
  return entry.id;
}

export type RecordResponseArgs = {
  raw: string;
  status: number | null;
  ms: number;
  result: WireResult | null;
  error: string | null;
};

/** Attach the response to a previously recorded request id. */
export function recordResponse(id: number, response: RecordResponseArgs): void {
  if (!enabled || id < 0) {
    return;
  }
  let found = false;
  entries = entries.map(entry => {
    if (entry.id !== id) {
      return entry;
    }
    found = true;
    return { ...entry, response };
  });
  if (found) {
    notify();
  }
}

/** Entries for the given session (or all), in arrival order. */
export function getEntries(sessionId?: string): WireEntry[] {
  return sessionId ? entries.filter(entry => entry.sessionId === sessionId) : entries.slice();
}

export function clear(sessionId?: string): void {
  entries = sessionId ? entries.filter(entry => entry.sessionId !== sessionId) : [];
  notify();
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}


// Register the debug recorder as an optional transport observer. Importing the
// inspector enables capture; ordinary requests do not depend on this module.
setWireObserver({
  recordRequest: input => recordRequest(input as Parameters<typeof recordRequest>[0]),
  recordResponse: (requestId, input) => recordResponse(requestId, input as Parameters<typeof recordResponse>[1]),
});
