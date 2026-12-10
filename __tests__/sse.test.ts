/**
 * @format
 */

import { streamChat, type ChatConfig, type ChatMessage } from '../src/lib/sse';
import * as wireLog from '../src/ai/wireLog';

const config: ChatConfig = {
  base_url: 'https://example.test/v1',
  api_key: 'k',
  model: 'm',
  temperature: 0.8,
  max_tokens: 64,
  extra_json: '{}',
};
const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }];

function frame(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
}

const DONE_FRAME = 'data: [DONE]\n\n';

class MockXHR {
  static last: MockXHR | null = null;
  readyState = 0;
  status = 0;
  responseText = '';
  timeout = 0;
  onreadystatechange: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  aborted = false;

  constructor() {
    MockXHR.last = this;
  }
  open() {}
  setRequestHeader() {}
  send() {}
  abort() {
    this.aborted = true;
  }
  emit(readyState: number, responseText: string, status = 200) {
    this.readyState = readyState;
    this.responseText = responseText;
    this.status = status;
    this.onreadystatechange?.();
  }
}

function run(onDelta: (d: string) => void, onDone: () => void, onError: (e: Error) => void) {
  return streamChat({ config, messages, onDelta, onDone, onError });
}

describe('streamChat SSE parsing', () => {
  const original = (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest;

  beforeEach(() => {
    (globalThis as { XMLHttpRequest: unknown }).XMLHttpRequest = MockXHR;
    MockXHR.last = null;
  });

  afterEach(() => {
    (globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest = original;
  });

  it('assembles progressive chunks and finishes on [DONE]', () => {
    const deltas: string[] = [];
    let done = false;
    run(
      d => deltas.push(d),
      () => {
        done = true;
      },
      () => {},
    );
    const xhr = MockXHR.last!;
    xhr.emit(3, frame('AB'));
    xhr.emit(3, frame('AB') + frame('CD'));
    xhr.emit(4, frame('AB') + frame('CD') + DONE_FRAME);
    expect(deltas.join('')).toBe('ABCD');
    expect(done).toBe(true);
  });

  it('recovers the full tail when only the final body is complete', () => {
    // Simulates lossy incremental delivery: nothing streamed incrementally, the
    // full body only shows up at readyState DONE.
    const deltas: string[] = [];
    let done = false;
    run(
      d => deltas.push(d),
      () => {
        done = true;
      },
      () => {},
    );
    const xhr = MockXHR.last!;
    const body = frame('{"type":"question",') + frame('"topic":"x"}') + DONE_FRAME;
    xhr.emit(4, body);
    expect(deltas.join('')).toBe('{"type":"question","topic":"x"}');
    expect(done).toBe(true);
  });

  it('recovers a dropped tail even if incremental stopped mid-JSON', () => {
    const deltas: string[] = [];
    let done = false;
    run(
      d => deltas.push(d),
      () => {
        done = true;
      },
      () => {},
    );
    const xhr = MockXHR.last!;
    const full = frame('"这本书主要') + frame('面向的目标读者群体"}') + DONE_FRAME;
    // Incremental only delivered the first frame's partial text.
    xhr.emit(3, frame('"这本书主要'));
    xhr.emit(4, full);
    expect(deltas.join('')).toBe('"这本书主要面向的目标读者群体"}');
    expect(done).toBe(true);
  });

  it('parses CRLF-delimited SSE frames (sse-starlette / FastAPI style)', () => {
    const deltas: string[] = [];
    let done = false;
    run(
      d => deltas.push(d),
      () => {
        done = true;
      },
      e => {
        throw e;
      },
    );
    const xhr = MockXHR.last!;
    const crlfFrame = (content: string) =>
      `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\r\n\r\n`;
    xhr.emit(
      4,
      ': ping - 2026-01-01\r\n\r\n' +
        crlfFrame('AB') +
        crlfFrame('CD') +
        'data: [DONE]\r\n\r\n',
    );
    expect(deltas.join('')).toBe('ABCD');
    expect(done).toBe(true);
  });

  it('treats heartbeat/comment frames as liveness (no false timeout)', () => {
    jest.useFakeTimers();
    try {
      let error: Error | null = null;
      const deltas: string[] = [];
      run(
        d => deltas.push(d),
        () => {},
        e => {
          error = e;
        },
      );
      const xhr = MockXHR.last!;
      let body = '';
      const push = (chunk: string) => {
        body += chunk;
        xhr.emit(3, body);
      };

      push(': ping\r\n\r\n');
      jest.advanceTimersByTime(20_000);
      push(': ping\r\n\r\n');
      jest.advanceTimersByTime(20_000);
      // Two 20s heartbeats span 40s > the 30s first-token budget. Without the
      // liveness fix the first timer would have fired at 30s.
      push(`data: ${JSON.stringify({ choices: [{ delta: { content: 'OK' } }] })}\r\n\r\n`);
      push('data: [DONE]\r\n\r\n');

      expect(error).toBeNull();
      expect(deltas.join('')).toBe('OK');
    } finally {
      jest.useRealTimers();
    }
  });

  it('bytes arriving without a complete event still count as liveness', () => {
    jest.useFakeTimers();
    try {
      let error: Error | null = null;
      run(
        () => {},
        () => {},
        e => {
          error = e;
        },
      );
      const xhr = MockXHR.last!;
      let body = '';
      const push = (chunk: string) => {
        body += chunk;
        xhr.emit(3, body);
      };

      // A tool-call frame dribbled out in pieces, never finishing an event
      // delimiter. Each chunk is < the 60s idle budget, so the stream is alive.
      push('data: {"choices":[{"delta":{"tool_calls":[{"index":0,');
      jest.advanceTimersByTime(25_000);
      push('"function":{"name":"emit_');
      jest.advanceTimersByTime(25_000);
      push('cards","arguments":"{\\"items\\":[');
      jest.advanceTimersByTime(25_000);
      push(']}}]}}]}\n\n');
      jest.advanceTimersByTime(10_000);

      expect(error).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('times out when the stream truly stalls (no new bytes)', () => {
    jest.useFakeTimers();
    try {
      let error: Error | null = null;
      run(
        () => {},
        () => {},
        e => {
          error = e;
        },
      );
      const xhr = MockXHR.last!;
      xhr.emit(3, 'data: {"choices":[{"delta":{"content":"半');
      jest.advanceTimersByTime(61_000);
      expect(error).toBeTruthy();
      expect((error as unknown as Error).message).toContain('超时');
    } finally {
      jest.useRealTimers();
    }
  });

  it('errors on an HTTP failure status', () => {
    let error: Error | null = null;
    run(
      () => {},
      () => {},
      e => {
        error = e;
      },
    );
    const xhr = MockXHR.last!;
    xhr.emit(4, 'nope', 500);
    expect(error).toBeTruthy();
    expect((error as unknown as Error).message).toContain('HTTP 500');
  });

  it('surfaces the provider error message on 429', () => {
    let error: Error | null = null;
    run(
      () => {},
      () => {},
      e => {
        error = e;
      },
    );
    const xhr = MockXHR.last!;
    const body = JSON.stringify({
      error: { code: '', message: '您已达到免费用户的 API 速率限制。', type: 'AgnesAI_error' },
    });
    xhr.emit(4, body, 429);
    expect(error).toBeTruthy();
    const message = (error as unknown as Error).message;
    expect(message).toContain('HTTP 429');
    expect(message).toContain('速率限制');
  });

  it('errors when the stream closes with no content and no [DONE]', () => {
    let error: Error | null = null;
    run(
      () => {},
      () => {},
      e => {
        error = e;
      },
    );
    const xhr = MockXHR.last!;
    xhr.emit(4, '');
    expect(error).toBeTruthy();
  });

  it('captures the exact request body + response when wired', () => {
    wireLog.enable();
    try {
      wireLog.beginTurn('s1');
      let content = '';
      streamChat({
        config,
        messages,
        wire: { sessionId: 's1' },
        onDelta: () => {},
        onDone: result => {
          content = result.content;
        },
        onError: e => {
          throw e;
        },
      });
      const xhr = MockXHR.last!;
      xhr.emit(4, frame('OK') + DONE_FRAME);
      const [entry] = wireLog.getEntries('s1');
      expect(entry.body).toContain('"messages"');
      expect(entry.toolsEnabled).toBe(false);
      expect(entry.response?.result?.content).toBe('OK');
      expect(content).toBe('OK');
    } finally {
      wireLog.disable();
    }
  });

  it('reports streamed tool-call name fragments early via onToolCallName', () => {
    const names: string[] = [];
    let toolCalls: unknown = null;
    streamChat({
      config,
      messages,
      tools: [],
      onDelta: () => {},
      onToolCallName: fragment => names.push(fragment),
      onDone: result => {
        toolCalls = result.toolCalls;
      },
      onError: e => {
        throw e;
      },
    });
    const xhr = MockXHR.last!;
    const toolFrame = (fragment: Record<string, unknown>) =>
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [fragment] } }] })}\n\n`;
    xhr.emit(
      4,
      toolFrame({ index: 0, id: 'c1', function: { name: 'emit_' } }) +
        toolFrame({ index: 0, function: { name: 'cards', arguments: '{"items":[]}' } }) +
        DONE_FRAME,
    );
    expect(names).toEqual(['emit_', 'cards']);
    expect(toolCalls).toEqual([
      { id: 'c1', type: 'function', function: { name: 'emit_cards', arguments: '{"items":[]}' } },
    ]);
  });
});

