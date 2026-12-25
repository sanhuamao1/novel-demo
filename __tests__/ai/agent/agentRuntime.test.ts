import { runAgent } from '../../../src/ai/agent/runtime/agentRuntime';
import { executeTool } from '../../../src/ai/agent/tools';
import { streamChat } from '../../../src/ai/core/transport/sse';
import type { ChatResult } from '../../../src/ai/core/transport/sse';
import { AGENT_TOOLS } from '../../../src/ai/agent/tools/definitions';

jest.mock('../../../src/ai/core/transport/sse', () => ({
  chatOnce: jest.fn(),
  isConnectionError: jest.fn(() => false),
  streamChat: jest.fn(),
}));
jest.mock('../../../src/ai/agent/tools', () => ({
  executeTool: jest.fn(),
  isTerminalTool: (name: string) => name === 'emit_cards' || name === 'emit_connections' || name === 'ask_question',
}));

const config = {
  base_url: 'https://example.test/v1',
  api_key: 'test',
  model: 'test-model',
  temperature: 0,
  max_tokens: 1024,
  extra_json: '{}',
};
const toolContext = { db: {} as never, bookId: 'book-1' };

function toolCall(id: string, name: string, args: unknown) {
  return { id, type: 'function' as const, function: { name, arguments: JSON.stringify(args) } };
}

function queueResponses(responses: ChatResult[]) {
  const queue = [...responses];
  (streamChat as unknown as jest.Mock).mockImplementation(({ onDone }) => {
    const next = queue.shift();
    if (!next) throw new Error('Unexpected model step');
    onDone(next);
    return jest.fn();
  });
}

async function flushAsyncWork() {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('runAgent tool loop', () => {
  it('accepts paired card drafts and independent connection suggestions', async () => {
    const plan = { suggestions: [{ key: 's', line: { kind: 'card', id: 'line' },
      event: { kind: 'draft', key: 'd' }, stateBefore: '陌生', stateAfter: '合作' }] };
    const db = { execute: async (sql: string) => ({ rows: sql.includes('FROM lore_items i JOIN lore_categories')
      ? [{ id: 'line', title: '关系', category_key: 'narrative_relation', category_name: '关系线',
        placement: 'narrative', content_md: '', chapter_count: 0, in_chapter: 0 }] : [] }) };
    queueResponses([{ content: '建议补充相遇。', reasoning: '', finishReason: 'tool_calls', toolCalls: [
      toolCall('cards', 'emit_cards', { items: [{ draftKey: 'd', categoryName: '事件', title: '相遇', contentMd: '经过：见面' }] }),
      toolCall('plan', 'emit_connections', plan),
    ] }]);
    const onFinal = jest.fn();
    const onError = jest.fn();
    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [],
      toolContext: { db: db as never, bookId: 'book', scope: {
        mode: 'planning', bookId: 'book', selectedCardIds: ['line'], selectedChapterIds: [],
      } }, onFinal, onError });
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(onError).not.toHaveBeenCalled();
    expect(onFinal).toHaveBeenCalledWith(expect.objectContaining({ kind: 'connections',
      items: [expect.objectContaining({ draftKey: 'd' })], preamble: '建议补充相遇。',
      plan: { suggestions: [expect.objectContaining({ key: 's', stateAfter: '合作' })] } }));
  });

  it('retries an empty response after retrieval', async () => {
    queueResponses([
      { content: '', reasoning: '', finishReason: 'tool_calls', toolCalls: [toolCall('read-1', 'search_cards', { query: '锦衣卫' })] },
      { content: '', reasoning: '思考', finishReason: 'stop', toolCalls: [] },
      { content: '候选名字有沈砚、陆昭。', reasoning: '', finishReason: 'stop', toolCalls: [] },
    ]);
    (executeTool as unknown as jest.Mock).mockResolvedValue('{"items":[]}');
    const onFinal = jest.fn();
    const onError = jest.fn();
    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '给锦衣卫想个名字' }], toolContext, onFinal, onError });
    await flushAsyncWork();
    expect(onFinal).toHaveBeenCalledWith({ kind: 'text', text: '候选名字有沈砚、陆昭。' });
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports repeated empty responses as an error', async () => {
    const empty: ChatResult = { content: '', reasoning: '', finishReason: 'stop', toolCalls: [] };
    queueResponses([empty, empty, empty]);
    const onFinal = jest.fn();
    const onError = jest.fn();
    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [], toolContext, onFinal, onError });
    await flushAsyncWork();
    expect(onFinal).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
  });
  it('returns a useful message when a forced final response contains invalid mixed calls', async () => {
    queueResponses([{
      content: '', reasoning: '', finishReason: 'tool_calls',
      toolCalls: [toolCall('terminal', 'emit_cards', {}), toolCall('read', 'search_cards', { query: 'a' })],
    }]);
    const onFinal = jest.fn();
    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [], toolContext, maxSteps: 0, onFinal, onError: jest.fn() });
    await flushAsyncWork();
    expect(executeTool).not.toHaveBeenCalled();
    expect(onFinal).toHaveBeenCalledWith({ kind: 'text', text: '本次请求未能生成有效结果，请重试。' });
  });
  it('executes read calls before deferring a mixed terminal call', async () => {
    queueResponses([
      {
        content: '', reasoning: '', finishReason: 'tool_calls',
        toolCalls: [
          toolCall('terminal-1', 'emit_cards', { items: [{ categoryName: '人物', title: '林越', contentMd: '简介：主角' }] }),
          toolCall('read-1', 'search_cards', { query: '主角' }),
        ],
      },
      {
        content: '', reasoning: '', finishReason: 'tool_calls',
        toolCalls: [toolCall('terminal-2', 'emit_cards', { items: [{ categoryName: '人物', title: '林越', contentMd: '简介：主角' }] })],
      },
    ]);
    (executeTool as unknown as jest.Mock).mockResolvedValue(JSON.stringify({ count: 1, items: [{ id: 'card-1' }] }));
    const onFinal = jest.fn();
    const onError = jest.fn();

    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '生成主角卡' }], toolContext, onFinal, onError });
    await flushAsyncWork();

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal.mock.calls[0][0]).toMatchObject({ kind: 'cards' });
    expect(onError).not.toHaveBeenCalled();
  });

  it('retries a transient tool failure once and then continues', async () => {
    queueResponses([
      { content: '', reasoning: '', finishReason: 'tool_calls', toolCalls: [toolCall('read-1', 'search_cards', { query: '主角' })] },
      { content: '完成', reasoning: '', finishReason: 'stop', toolCalls: [] },
    ]);
    (executeTool as unknown as jest.Mock)
      .mockResolvedValueOnce(JSON.stringify({ error: 'database is locked', errorCode: 'transient', retryable: true }))
      .mockResolvedValueOnce(JSON.stringify({ count: 1, items: [] }));
    const onFinal = jest.fn();
    const onError = jest.fn();

    runAgent({ config, tools: [{ type: 'function', function: { name: 'search_cards', description: '', parameters: {} } }], system: 'system', history: [{ role: 'user', content: '查找' }], toolContext, onFinal, onError });
    await flushAsyncWork();

    expect(executeTool).toHaveBeenCalledTimes(2);
    expect(onFinal).toHaveBeenCalledWith({ kind: 'text', text: '完成' });
    expect(onError).not.toHaveBeenCalled();
  });



  it('does not arbitrarily choose between multiple terminal calls', async () => {
    queueResponses([
      {
        content: '', reasoning: '', finishReason: 'tool_calls',
        toolCalls: [
          toolCall('terminal-1', 'emit_cards', { items: [{ categoryName: '人物', title: '甲', contentMd: '简介：甲' }] }),
          toolCall('terminal-2', 'ask_question', { question: '选择方向？', options: [{ label: '方向一' }] }),
        ],
      },
      { content: '请重新选择一个明确结果。', reasoning: '', finishReason: 'stop', toolCalls: [] },
    ]);
    const onFinal = jest.fn();

    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '继续' }], toolContext, onFinal, onError: jest.fn() });
    await flushAsyncWork();

    expect(executeTool).not.toHaveBeenCalled();
    expect(onFinal).toHaveBeenCalledWith({ kind: 'text', text: '请重新选择一个明确结果。' });
  });

  it('keeps terminal tools available when the step budget is exhausted', async () => {
    queueResponses([
      {
        content: '', reasoning: '', finishReason: 'tool_calls',
        toolCalls: [toolCall('terminal-1', 'emit_cards', { items: [{ categoryName: '人物', title: '林越', contentMd: '简介：主角' }] })],
      },
    ]);
    const onFinal = jest.fn();
    const onError = jest.fn();

    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '生成主角卡' }], toolContext, maxSteps: 0, onFinal, onError });
    await flushAsyncWork();

    expect(streamChat).toHaveBeenCalledTimes(1);
    expect((streamChat as unknown as jest.Mock).mock.calls[0][0].tools.map((item: { function: { name: string } }) => item.function.name)).toEqual(['emit_cards', 'emit_connections', 'ask_question']);
    expect(onFinal).toHaveBeenCalledWith(expect.objectContaining({ kind: 'cards' }));
    expect(onError).not.toHaveBeenCalled();
  });



  it('does not cache a transient failure after its retry budget is exhausted', async () => {
    const sameCall = toolCall('read-1', 'search_cards', { query: '主角' });
    queueResponses([
      { content: '', reasoning: '', finishReason: 'tool_calls', toolCalls: [sameCall] },
      { content: '', reasoning: '', finishReason: 'tool_calls', toolCalls: [toolCall('read-2', 'search_cards', { query: '主角' })] },
      { content: '已完成', reasoning: '', finishReason: 'stop', toolCalls: [] },
    ]);
    let attempts = 0;
    (executeTool as unknown as jest.Mock).mockImplementation(async () => {
      attempts += 1;
      return attempts < 4
        ? JSON.stringify({ error: 'database is locked', errorCode: 'transient', retryable: true })
        : JSON.stringify({ count: 1, items: [] });
    });
    const onFinal = jest.fn();

    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '查找' }], toolContext, onFinal, onError: jest.fn() });
    await flushAsyncWork();

    expect(attempts).toBe(4);
    expect(onFinal).toHaveBeenCalledWith({ kind: 'text', text: '已完成' });
  });

  it('does not retry permanent tool failures', async () => {
    queueResponses([
      { content: '', reasoning: '', finishReason: 'tool_calls', toolCalls: [toolCall('read-1', 'search_cards', { query: '主角' })] },
      { content: '未找到相关资料', reasoning: '', finishReason: 'stop', toolCalls: [] },
    ]);
    (executeTool as unknown as jest.Mock).mockResolvedValue(JSON.stringify({ error: '参数错误', errorCode: 'invalid_arguments', retryable: false }));
    const onFinal = jest.fn();

    runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '查找' }], toolContext, onFinal, onError: jest.fn() });
    await flushAsyncWork();

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith({ kind: 'text', text: '未找到相关资料' });
  });

  it('aborts the active stream immediately when cancelled', () => {
    const abortStream = jest.fn();
    (streamChat as unknown as jest.Mock).mockReturnValue(abortStream);
    const abort = runAgent({ config, tools: AGENT_TOOLS, system: 'system', history: [{ role: 'user', content: '继续' }], toolContext, onFinal: jest.fn(), onError: jest.fn() });

    abort();

    expect(abortStream).toHaveBeenCalledTimes(1);
  });

  it('does not execute subsequent calls after cancellation', async () => {
    let resolveTool: ((value: string) => void) | undefined;
    queueResponses([
      { content: '', reasoning: '', finishReason: 'tool_calls', toolCalls: [toolCall('read-1', 'search_cards', { query: 'a' }), toolCall('read-2', 'read_card', { id: 'card-1' })] },
    ]);
    (executeTool as unknown as jest.Mock).mockImplementation(() => new Promise<string>(resolve => { resolveTool = resolve; }));
    const abort = runAgent({ config, tools: [{ type: 'function', function: { name: 'search_cards', description: '', parameters: {} } }], system: 'system', history: [{ role: 'user', content: '查找' }], toolContext, onFinal: jest.fn(), onError: jest.fn() });
    await Promise.resolve();
    abort();
    resolveTool?.(JSON.stringify({ count: 0, items: [] }));
    await flushAsyncWork();

    expect(executeTool).toHaveBeenCalledTimes(1);
  });
});
