import type { AiSessionRow } from '../src/db/types';
import { getDb } from '../src/db/db';
import { send, abort } from '../src/ai/agent/session/conversationStore';
import { executeTool } from '../src/ai/agent/tools/executors';
import { createReadScope } from '../src/ai/context/scope/readScope';
import { runAgent } from '../src/ai/agent/runtime/agentRuntime';
import { getAgentTools } from '../src/ai/agent/tools';
import { buildScopedSystem } from '../src/ai/context/scope/scopedSystem';

jest.mock('../src/db/db', () => ({ getDb: jest.fn() }));
jest.mock('../src/ai/core/providers/resolveProvider', () => ({
  resolveProvider: jest.fn(async () => ({
    model: 'test', supportsTools: true,
    requestConfig: { base_url: 'https://example.test', api_key: 'test', model: 'test',
      temperature: 0, max_tokens: 1000, extra_json: '' },
  })),
}));

test('session sends separate planning, writing and global requests after scope changes', async () => {
  const session = {
    id: 'session', book_id: 'book', capability_key: 'chat', stage_key: null,
    preset_id: null, turn_count: 0, config_json: JSON.stringify({
      attachments: [], instruction: '', readScope: { mode: 'planning' },
    }),
  } as AiSessionRow;
  const messages: Record<string, unknown>[] = [];
  const cards = [
    { id: 'outline', title: '总纲', category_key: 'outline_overall', category_name: '总纲',
      placement: 'outline', content_md: 'FUTURE_OUTLINE_SECRET', chapter_count: 0, in_chapter: 0 },
    { id: 'event', title: '调查', category_key: 'event', category_name: '事件',
      placement: 'outline', content_md: '本章计划', chapter_count: 1, in_chapter: 1 },
  ];
  const db = { execute: async (sql: string, args: unknown[] = []) => {
    let rows: unknown[] = [];
    if (sql.includes('FROM ai_sessions WHERE id')) rows = [session];
    else if (sql.includes('FROM lore_items i JOIN lore_categories')) rows = cards;
    else if (sql.includes('FROM chapters WHERE book_id')) rows = [
      { id: 'c1', book_id: 'book', title: '第一章', content: '', outline: '开端', sort: 1, created_at: 1 },
      { id: 'c2', book_id: 'book', title: '第二章', content: 'FUTURE_BODY_SECRET', outline: '', sort: 2, created_at: 2 },
    ];
    else if (sql.includes('FROM books WHERE')) rows = [{ title: '测试作品' }];
    else if (sql.includes('FROM lore_categories WHERE')) rows = [];
    else if (sql.includes('FROM ai_messages WHERE session_id')) rows = [...messages];
    else if (sql.includes('MAX(sort)')) rows = [{ max_sort: messages.length - 1 }];
    else if (sql.includes('INSERT INTO ai_messages')) {
      messages.push({ id: args[0], session_id: args[1], role: args[2], content: args[3],
        status: args[4], context_json: args[5], meta_json: args[6], sort: args[7] });
    }
    return { rows };
  } };
  (getDb as jest.Mock).mockResolvedValue(db);
  const bodies: string[] = [];
  const original = globalThis.XMLHttpRequest;
  class CaptureXHR {
    open() {}
    setRequestHeader() {}
    send(body: string) { bodies.push(body); }
    abort() {}
  }
  globalThis.XMLHttpRequest = CaptureXHR as unknown as typeof XMLHttpRequest;
  try {
    await send(session, 'FUTURE_USER_DISCUSSION', [{ kind: 'card', id: 'outline' }]);
    abort(session.id);
    session.config_json = JSON.stringify({ attachments: [], instruction: '',
      readScope: { mode: 'writing', chapterId: 'c1' } });
    await send(session, '写第一章');
    abort(session.id);
    session.config_json = JSON.stringify({ attachments: [], instruction: '', readScope: { mode: 'global' } });
    await send(session, '全局检查');
    abort(session.id);
  } finally {
    abort(session.id);
    globalThis.XMLHttpRequest = original;
  }
  expect(bodies).toHaveLength(3);
  expect(bodies[0]).toContain('FUTURE_OUTLINE_SECRET');
  expect(bodies[1]).toContain('本章计划');
  expect(bodies[1]).not.toContain('FUTURE_OUTLINE_SECRET');
  expect(bodies[1]).not.toContain('FUTURE_BODY_SECRET');
  expect(bodies[1]).not.toContain('FUTURE_USER_DISCUSSION');
  expect(bodies[2]).toContain('全局编辑');
  const globalContext = { db: db as never, bookId: 'book',
    scope: createReadScope({ bookId: 'book', mode: 'global' }) };
  expect(JSON.parse(await executeTool('read_card', '{"id":"outline"}', globalContext)).content)
    .toContain('FUTURE_OUTLINE_SECRET');
  expect(JSON.parse(await executeTool('read_chapter', '{"id":"c2"}', globalContext)).content)
    .toContain('FUTURE_BODY_SECRET');
  const writingContext = { ...globalContext, scope: createReadScope({ bookId: 'book', mode: 'writing', chapterId: 'c1' }) };
  expect(JSON.parse(await executeTool('read_card', '{"id":"outline","mode":"global"}', writingContext)).error)
    .toBeTruthy();
  expect(JSON.parse(await executeTool('read_chapter', '{"id":"c2"}', writingContext)).error).toBeTruthy();
});

test('a model tool call cannot expand writing scope in the next wire request', async () => {
  const db = { execute: async (sql: string) => {
    if (sql.includes('FROM lore_items i JOIN lore_categories')) return { rows: [
      { id: 'future', title: '未来总纲', category_key: 'outline_overall', category_name: '总纲',
        placement: 'outline', content_md: 'FUTURE_SECRET', chapter_count: 0, in_chapter: 0 },
    ] };
    if (sql.includes('FROM chapters WHERE book_id')) return { rows: [
      { id: 'c1', book_id: 'book', title: '第一章', content: '', outline: '本章章纲', sort: 1, created_at: 1 },
    ] };
    if (sql.includes('FROM books WHERE')) return { rows: [{ title: '作品' }] };
    return { rows: [] };
  } } as never;
  const scope = createReadScope({ bookId: 'book', mode: 'writing', chapterId: 'c1' });
  const tools = getAgentTools({ bookId: 'book', mode: 'writing' });
  const { system } = await buildScopedSystem(db, scope, {
    toolsEnabled: true, allowedTools: tools.map(t => t.function.name),
  });
  const bodies: string[] = [];
  const original = globalThis.XMLHttpRequest;
  class ReplyXHR {
    status = 200;
    readyState = 0;
    responseText = '';
    onreadystatechange?: () => void;
    open() {}
    setRequestHeader() {}
    abort() {}
    send(body: string) {
      bodies.push(body);
      const delta = bodies.length === 1
        ? { tool_calls: [{ index: 0, id: 'read', type: 'function', function: {
          name: 'read_card', arguments: '{"id":"future","mode":"global"}',
        } }] }
        : { content: '完成' };
      this.responseText = 'data: ' + JSON.stringify({ choices: [{ delta,
        finish_reason: bodies.length === 1 ? 'tool_calls' : 'stop' }] }) + '\n\ndata: [DONE]\n\n';
      Promise.resolve().then(() => { this.readyState = 4; this.onreadystatechange?.(); });
    }
  }
  globalThis.XMLHttpRequest = ReplyXHR as unknown as typeof XMLHttpRequest;
  try {
    await new Promise<void>((resolve, reject) => {
      runAgent({ config: { base_url: 'https://example.test', api_key: 'test', model: 'test',
        temperature: 0, max_tokens: 1000, extra_json: '' }, tools, system,
      history: [{ role: 'user', content: '写本章' }], toolContext: { db, bookId: 'book', scope },
      onFinal: () => resolve(), onError: reject });
    });
  } finally {
    globalThis.XMLHttpRequest = original;
  }
  expect(bodies).toHaveLength(2);
  const second = JSON.parse(bodies[1]);
  expect(second.messages.some((m: { role: string; content: string }) =>
    m.role === 'tool' && m.content.includes('不在当前资料范围内'))).toBe(true);
  expect(bodies.join('')).not.toContain('FUTURE_SECRET');
});
