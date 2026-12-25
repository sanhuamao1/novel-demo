import type { DB } from '@op-engineering/op-sqlite';
import { createReadScope, scopeKey } from '../src/ai/context/scope/readScope';
import { buildScopedSystem } from '../src/ai/context/scope/scopedSystem';
import { projectReadView, resolveScopedRefs, type ScopeCard, type ScopeChapter } from '../src/ai/context/scope/readView';
import { scopedHistory } from '../src/ai/context/scope/scopedHistory';
import { renderRelated } from '../src/ai/context/related/renderer';
import { executeTool } from '../src/ai/agent/tools/executors';
import { streamChat } from '../src/ai/core/transport/sse';
import { parseSessionConfig, serializeSessionConfig } from '../src/ai/agent/session/sessionConfig';

const chapters: ScopeChapter[] = [7, 8, 9, 20].map(n => ({
  id: `ch${n}`, book_id: 'book', title: `第${n}章`, sort: n, created_at: n,
  content: n === 20 ? 'FUTURE_CHAPTER_SECRET' : `第${n}章正文`,
  outline: n === 9 ? '本章调查计划' : n === 20 ? 'FUTURE_OUTLINE_SECRET' : '',
}));
function card(id: string, category: string, content: string, count = 0, inChapter = 0): ScopeCard {
  return { id, title: id, category_key: category, category_name: category, placement: 'narrative',
    content_md: content, chapter_count: count, in_chapter: inChapter };
}
const cards = [
  card('relation', 'narrative_relation', 'FUTURE_RELATION_SECRET'),
  card('outline', 'outline_overall', 'FUTURE_OUTLINE_PLAN'),
  card('person', 'character', 'PERSON_SECRET_UNTIL_SELECTED'),
  card('event9', 'event', '本章拟调查港口', 1, 1),
  card('cross', 'event', 'CROSS_CHAPTER_END_SECRET', 2, 1),
];
function database(): DB {
  const execute = async (sql: string, args: unknown[] = []) => {
    let rows: unknown[] = [];
    if (sql.includes('FROM lore_items i JOIN lore_categories')) rows = args[1] === 'book' ? cards : [];
    else if (sql.includes('FROM chapters WHERE book_id')) rows = args[0] === 'book' ? chapters : [];
    else if (sql.includes('FROM lore_relations r')) rows = [
      { source_item_id: 'person', target_item_id: 'relation', direction: 'both',
        description: 'FUTURE_RELATION_SECRET', note: null },
    ];
    else if (sql.includes('FROM books WHERE')) rows = [{ title: '测试作品' }];
    else if (sql.includes('FROM lore_categories WHERE')) rows = [...new Set(cards.map(c => c.category_key))]
      .map(key => ({ id: key, key, name: key, view: 'card' }));
    else if (sql.includes('FROM md_templates')) rows = [];
    else if (sql.includes('GROUP BY category_id')) rows = [];
    return { rows };
  };
  return { execute } as unknown as DB;
}

test('writing request on the wire excludes unselected future material, including tool and history paths', async () => {
  const db = database();
  const refs = [{ kind: 'card' as const, id: 'person' }];
  const scope = createReadScope({ mode: 'writing', bookId: 'book', chapterId: 'ch9', targetLineId: 'relation' }, refs);
  const { system, view } = await buildScopedSystem(db, scope, { toolsEnabled: true, allowedTools: [] });
  const related = renderRelated(await resolveScopedRefs(db, scope, refs, view));
  const ctx = { db, bookId: 'book', scope };
  const search = JSON.parse(await executeTool('search_cards', JSON.stringify({ query: 'FUTURE', mode: 'global' }), ctx));
  const read = JSON.parse(await executeTool('read_card', '{"id":"relation","mode":"global"}', ctx));
  const chapter = JSON.parse(await executeTool('read_chapter', '{"id":"ch20"}', ctx));
  const connections = JSON.parse(await executeTool('read_connections', '{"id":"relation","mode":"global"}', ctx));
  expect(connections.error).toBeTruthy();
  const visibleConnections = JSON.parse(await executeTool('read_connections', '{"mode":"global"}', ctx));
  expect(visibleConnections.relations).toEqual([]);
  expect(visibleConnections.beats).toEqual([]);
  const list = JSON.parse(await executeTool('list_cards', '{"category":"narrative_relation"}', ctx));
  expect(search.count).toBe(0);
  expect(read.error).toBeTruthy();
  expect(chapter.error).toBeTruthy();
  expect(list.items).toEqual([]);
  const key = scopeKey(scope);
  const history = scopedHistory([
    { id: 'old', context_json: JSON.stringify({ scopeKey: key, turnRender: 'OLD_SECRET' }) },
    { id: 'legacy', context_json: null },
    { id: 'now', context_json: JSON.stringify({ scopeKey: key }) },
  ], scope, key, 'now');
  expect(history.map(m => m.id)).toEqual(['now']);
  expect(system).toContain('"status":"unknown"');

  const sent: string[] = [];
  const original = globalThis.XMLHttpRequest;
  class CaptureXHR {
    open() {}
    setRequestHeader() {}
    send(body: string) { sent.push(body); }
    abort() {}
  }
  globalThis.XMLHttpRequest = CaptureXHR as unknown as typeof XMLHttpRequest;
  try {
    const abort = streamChat({
      config: { base_url: 'https://example.test', api_key: 'test', model: 'test',
        temperature: 0, max_tokens: 100, extra_json: '' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: '续写本章\n' + related },
        { role: 'tool', content: JSON.stringify({ search, read, chapter, list, connections, visibleConnections }), tool_call_id: 'test' },
      ],
      onDelta: () => {}, onDone: () => {}, onError: () => {},
    });
    abort();
  } finally {
    globalThis.XMLHttpRequest = original;
  }
  expect(sent).toHaveLength(1);
  const body = sent[0];
  for (const secret of ['FUTURE_RELATION_SECRET', 'FUTURE_OUTLINE_PLAN', 'FUTURE_CHAPTER_SECRET',
    'FUTURE_OUTLINE_SECRET', 'CROSS_CHAPTER_END_SECRET', 'OLD_SECRET']) expect(body).not.toContain(secret);
  expect(body).toContain('本章调查计划');
  expect(body).toContain('本章拟调查港口');
  expect(body).toContain('PERSON_SECRET_UNTIL_SELECTED');
  expect(body).toContain('unknown');
  expect(body).toContain('第8章正文');
});

test('planning selections and explicit global editing expose plans with labels', async () => {
  const db = database();
  const planning = createReadScope({ mode: 'planning', bookId: 'book', chapterId: 'ch9' },
    [{ kind: 'card', id: 'relation' }]);
  const { view } = await buildScopedSystem(db, planning, { toolsEnabled: true, allowedTools: [] });
  expect(view.cards.find(c => c.id === 'relation')?.source.layer).toBe('plan');
  expect(view.cards.some(c => c.id === 'outline')).toBe(false);
  const globalScope = createReadScope({ mode: 'global', bookId: 'book' });
  const globalView = (await buildScopedSystem(db, globalScope, { toolsEnabled: true, allowedTools: [] })).view;
  expect(globalView.cards.some(c => c.id === 'outline')).toBe(true);
  expect(globalView.chapters.some(c => c.id === 'ch20')).toBe(true);
  const missing = createReadScope({ mode: 'writing', bookId: 'book' });
  const missingView = (await buildScopedSystem(db, missing, { toolsEnabled: false, allowedTools: [] })).view;
  expect(missingView.warning).toBeTruthy();
  expect(missingView.cards).toEqual([]);
  expect(missingView.chapters).toEqual([]);
});

test('scope configuration round trips and rejects invalid modes', () => {
  const config = { attachments: [], instruction: '', readScope: { mode: 'writing' as const, chapterId: 'ch9' } };
  expect(parseSessionConfig(serializeSessionConfig(config)).readScope).toEqual(config.readScope);
  expect(parseSessionConfig('{"readScope":{"mode":"unrestricted"}}').readScope).toBeUndefined();
});

test('chapter plan choices are preserved and enforced on every projected card', () => {
  const readScope = { mode: 'writing' as const, chapterId: 'ch9', planEventIds: ['cross'], excludedEventIds: ['event9'] };
  const scope = createReadScope({ bookId: 'book', ...readScope }, [{ kind: 'card', id: 'event9' }]);
  const view = projectReadView(scope, cards, chapters);
  expect(view.cards.map(c => c.id)).toContain('cross');
  expect(view.cards.map(c => c.id)).not.toContain('event9');
  expect(view.context.some(c => c.source.id === 'cross' && c.source.kind === 'event_plan')).toBe(true);
  expect(parseSessionConfig(serializeSessionConfig({ attachments: [], instruction: '', readScope })).readScope).toEqual(readScope);
  const outside = projectReadView(createReadScope({ bookId: 'book', ...readScope, chapterId: 'ch8', planEventIds: ['cross'] }),
    cards.map(c => ({ ...c, in_chapter: 0 })), chapters);
  expect(outside.cards.some(c => c.id === 'cross')).toBe(false);
});

test('continuity reads only the previous chapter tail unless explicitly selected', () => {
  const input = chapters.map(chapter => chapter.id === 'ch8'
    ? { ...chapter, content: 'PRIVATE_PREFIX' + '尾'.repeat(2400) } : chapter);
  const scope = createReadScope({ mode: 'writing', bookId: 'book', chapterId: 'ch9' });
  const view = projectReadView(scope, cards, input);
  expect(view.chapters.map(chapter => chapter.id)).toEqual(['ch8', 'ch9']);
  expect(view.chapters[0].content).toHaveLength(2400);
  expect(view.chapters[0].content).not.toContain('PRIVATE_PREFIX');
  const selected = createReadScope({ mode: 'writing', bookId: 'book', chapterId: 'ch9' },
    [{ kind: 'chapter', id: 'ch8' }]);
  expect(projectReadView(selected, cards, input).chapters[0].content).toContain('PRIVATE_PREFIX');
});

test('guide planning exposes structural lines while writing keeps future plans out', async () => {
  const db = database();
  const planning = createReadScope({ bookId: 'book', mode: 'planning', stageKey: 'overall' });
  const { view, system } = await buildScopedSystem(db, planning, { toolsEnabled: true, allowedTools: [] });
  expect(view.cards.map(c => c.id)).toContain('relation');
  expect(view.cards.map(c => c.id)).toContain('outline');
  expect(view.cards.map(c => c.id)).not.toContain('cross');
  const ctx = { db, bookId: 'book', scope: planning };
  const result = JSON.parse(await executeTool('read_card', '{"id":"cross","mode":"global"}', ctx));
  expect(result.error).toBeTruthy();
  const writing = createReadScope({ bookId: 'book', mode: 'writing', stageKey: 'overall', chapterId: 'ch9' });
  const safe = await buildScopedSystem(db, writing, { toolsEnabled: true, allowedTools: [] });
  expect(safe.system).not.toContain('FUTURE_RELATION_SECRET');
  expect(safe.system).not.toContain('FUTURE_OUTLINE_PLAN');
  const denied = JSON.parse(await executeTool('read_card', '{"id":"relation","mode":"global"}',
    { db, bookId: 'book', scope: writing }));
  expect(denied.error).toBeTruthy();
  const sent: string[] = [];
  const original = globalThis.XMLHttpRequest;
  class CaptureXHR {
    open() {}
    setRequestHeader() {}
    send(body: string) { sent.push(body); }
    abort() {}
  }
  globalThis.XMLHttpRequest = CaptureXHR as unknown as typeof XMLHttpRequest;
  try {
    const abort = streamChat({
      config: { base_url: 'https://example.test', api_key: 'test', model: 'test',
        temperature: 0, max_tokens: 100, extra_json: '' },
      messages: [{ role: 'system', content: safe.system },
        { role: 'user', content: '写本章' }, { role: 'tool', content: JSON.stringify(denied), tool_call_id: 'test' }],
      onDelta: () => {}, onDone: () => {}, onError: () => {},
    });
    abort();
  } finally {
    globalThis.XMLHttpRequest = original;
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]).not.toContain('FUTURE_RELATION_SECRET');
  expect(sent[0]).not.toContain('FUTURE_OUTLINE_PLAN');
  expect(system).toContain('规划');
  expect(scopedHistory([{ id: 'old', context_json: JSON.stringify({ scopeKey: scopeKey(planning) }) },
    { id: 'now', context_json: null }], writing, scopeKey(writing), 'now').map(m => m.id)).toEqual(['now']);
});
