/**
 * @format
 */

import {
  beginTurn,
  clear,
  disable,
  enable,
  endTurn,
  getEntries,
  isEnabled,
  maskHeaders,
  recordRequest,
  recordResponse,
  subscribe,
} from '../src/ai/wireLog';

const body = JSON.stringify({
  model: 'm',
  temperature: 0.8,
  max_tokens: 64,
  stream: true,
  tool_choice: 'auto',
  messages: [
    { role: 'system', content: 'rules' },
    { role: 'user', content: 'hi' },
  ],
  tools: [{ type: 'function', function: { name: 'read_card' } }],
});

function request(sessionId: string, toolsEnabled = true) {
  return recordRequest({
    sessionId,
    url: 'https://example.test/v1/chat/completions',
    headers: { 'Content-Type': 'application/json' },
    body,
    toolsEnabled,
  });
}

describe('wireLog', () => {
  afterEach(() => {
    disable();
  });

  it('is a no-op while disabled', () => {
    expect(isEnabled()).toBe(false);
    const id = request('s1');
    expect(id).toBe(-1);
    expect(getEntries()).toEqual([]);
  });

  it('records request/response with parsed body when enabled', () => {
    enable();
    beginTurn('s1');
    const id = request('s1');
    expect(id).toBeGreaterThanOrEqual(0);
    recordResponse(id, {
      raw: 'data: [DONE]',
      status: 200,
      ms: 12,
      result: { content: 'ok', reasoning: '', toolCalls: [], finishReason: 'stop' },
      error: null,
    });
    const [entry] = getEntries('s1');
    expect(entry.turn).toBe(1);
    expect(entry.step).toBe(1);
    expect(entry.toolsEnabled).toBe(true);
    expect(entry.messages.map(m => m.role)).toEqual(['system', 'user']);
    expect(entry.tools).toHaveLength(1);
    expect(entry.meta.model).toBe('m');
    expect(entry.response?.result?.content).toBe('ok');
  });

  it('scopes entries by session and increments turns / steps', () => {
    enable();
    beginTurn('s1');
    request('s1');
    request('s1');
    endTurn('s1');
    beginTurn('s1');
    request('s1');
    beginTurn('s2');
    request('s2', false);

    const s1 = getEntries('s1');
    expect(s1.map(e => `${e.turn}.${e.step}`)).toEqual(['1.1', '1.2', '2.1']);
    const s2 = getEntries('s2');
    expect(s2).toHaveLength(1);
    expect(s2[0].toolsEnabled).toBe(false);
    expect(s2[0].turn).toBe(1);
  });

  it('masks secret headers but keeps the rest', () => {
    const masked = maskHeaders({
      'Content-Type': 'application/json',
      Authorization: 'Bearer sk-secret-value',
      'x-api-key': 'abc123',
    });
    expect(masked['Content-Type']).toBe('application/json');
    expect(masked.Authorization).not.toContain('sk-secret-value');
    expect(masked['x-api-key']).not.toContain('abc123');
  });

  it('notifies subscribers and clears by session', () => {
    enable();
    let calls = 0;
    const unsub = subscribe(() => {
      calls += 1;
    });
    beginTurn('s1');
    request('s1');
    expect(calls).toBeGreaterThan(0);
    clear('s1');
    expect(getEntries('s1')).toEqual([]);
    unsub();
  });
});
