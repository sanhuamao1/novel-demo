/**
 * @format
 */

import {
  extractAttributes,
  parseCardFields,
  parseSections,
  readSections,
  sectionTitles,
} from '../src/lib/cardAttributes';
import { PROVIDERS, getProvider } from '../src/lib/aiProviders';
import { bodyFor, type ChatMessage, type ChatTool } from '../src/lib/aiRequest';
import { applyThinking } from '../src/ai/provider';
import { executeTool } from '../src/ai/tools';
import { getAgentTools, isBookRetrievalTool, isTerminalTool } from '../src/ai/tools';
import { agentResultFromTerminal } from '../src/ai/agentResult';
import { parseTextToolCalls, stripToolCallMarkup } from '../src/ai/agentRuntime';
import type { AiConfigRow } from '../src/db/types';
import type { DB } from '@op-engineering/op-sqlite';

const CHARACTER = `## 一、角色封面
- 角色类型（单选：主角 / 配角 / 反派）：主角
- 性别：男
- 人物印象关键词（3～5 个）：孤傲、隐忍

## 二、基础信息
- 姓名：萧战
- 身份：北境将门遗孤

## 三、人格总结
- 人格总结（一句话）：守护族人、绝不退让。`;

describe('cardAttributes', () => {
  it('parses field:value pairs and ignores menu placeholders', () => {
    const fields = parseCardFields(CHARACTER);
    expect(fields.get('角色类型')).toBe('主角');
    expect(fields.get('性别')).toBe('男');
    expect(fields.get('身份')).toBe('北境将门遗孤');
  });

  it('extracts a category-curated index (character)', () => {
    const attrs = extractAttributes(CHARACTER, 'character');
    expect(attrs['角色类型']).toBe('主角');
    expect(attrs['性别']).toBe('男');
    expect(attrs['身份']).toBe('北境将门遗孤');
    expect(attrs['人格总结']).toBe('守护族人、绝不退让。');
  });

  it('falls back to the first several fields for unknown categories', () => {
    const attrs = extractAttributes(CHARACTER, 'custom_unknown');
    expect(Object.keys(attrs).length).toBeGreaterThan(0);
    expect(attrs['角色类型']).toBe('主角');
  });

  it('splits and reads requested sections by fuzzy heading match', () => {
    expect(sectionTitles(CHARACTER)).toEqual(['一、角色封面', '二、基础信息', '三、人格总结']);
    const { sections, missing } = readSections(CHARACTER, ['角色封面', '不存在的节']);
    expect(sections['一、角色封面']).toContain('角色类型');
    expect(missing).toEqual(['不存在的节']);
  });

  it('parses sections preserving bodies', () => {
    const sections = parseSections(CHARACTER);
    expect(sections[1].title).toBe('二、基础信息');
    expect(sections[1].body).toContain('姓名：萧战');
  });
});

describe('provider capabilities', () => {
  it('agnes and deepseek support tools + thinking', () => {
    const agnes = getProvider('agnes');
    expect(agnes.supportsTools).toBe(true);
    expect(agnes.supportsThinking).toBe(true);
    expect(agnes.thinkingField).toBe('chat_template');
    const deepseek = getProvider('deepseek');
    expect(deepseek.thinkingField).toBe('deepseek');
    expect(deepseek.supportsReasoningEffort).toBe(true);
  });

  it('custom does not support tools', () => {
    expect(getProvider('custom').supportsTools).toBe(false);
  });

  it('PROVIDERS entries are well formed', () => {
    for (const provider of PROVIDERS) {
      expect(typeof provider.supportsTools).toBe('boolean');
      expect(['deepseek', 'chat_template', 'none']).toContain(provider.thinkingField);
    }
  });
});

describe('applyThinking', () => {
  const baseConfig = {
    base_url: 'https://api.deepseek.com',
    api_key: 'k',
    model: 'deepseek-flash',
    temperature: 0.8,
    max_tokens: 4096,
    extra_json: '{}',
  } as AiConfigRow;

  it('injects DeepSeek thinking + reasoning_effort when enabled', () => {
    const out = applyThinking(baseConfig, true, getProvider('deepseek'));
    const body = JSON.parse(out.extra_json).body;
    expect(body.thinking).toEqual({ type: 'enabled' });
    expect(body.reasoning_effort).toBe('high');
  });

  it('injects chat_template_kwargs for Agnes', () => {
    const out = applyThinking(
      { ...baseConfig, extra_json: '{}' },
      true,
      getProvider('agnes'),
    );
    const body = JSON.parse(out.extra_json).body;
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(body.thinking).toBeUndefined();
  });

  it('leaves the config untouched when disabled', () => {
    const out = applyThinking(baseConfig, false, getProvider('deepseek'));
    expect(out.extra_json).toBe('{}');
  });
});

describe('bodyFor with tools', () => {
  const config = {
    base_url: 'https://x.test/v1',
    api_key: 'k',
    model: 'm',
    temperature: 0.5,
    max_tokens: 100,
    extra_json: '{}',
  };
  const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }];
  const tools: ChatTool[] = [
    {
      type: 'function',
      function: { name: 'search_cards', description: 'd', parameters: { type: 'object' } },
    },
  ];

  it('omits tools when none are supplied', () => {
    const body = JSON.parse(bodyFor(config, messages, true));
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });

  it('includes tools + auto tool_choice when supplied', () => {
    const body = JSON.parse(bodyFor(config, messages, true, { tools }));
    expect(body.tools).toHaveLength(1);
    expect(body.tool_choice).toBe('auto');
  });

  it('serializes assistant tool_calls and tool messages', () => {
    const msgs: ChatMessage[] = [
      { role: 'user', content: 'x' },
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_cards', arguments: '{}' } }],
      },
      { role: 'tool', tool_call_id: 'c1', content: '{"items":[]}' },
    ];
    const body = JSON.parse(bodyFor(config, msgs, true));
    expect(body.messages[1].tool_calls[0].id).toBe('c1');
    expect(body.messages[2].role).toBe('tool');
    expect(body.messages[2].tool_call_id).toBe('c1');
  });
});

describe('executeTool guards', () => {
  const ctx = { db: {} as DB, bookId: 'b1' };

  it('rejects unknown tools', async () => {
    const out = JSON.parse(await executeTool('nope', '{}', ctx));
    expect(out.error).toContain('未知工具');
  });

  it('rejects malformed JSON arguments', async () => {
    const out = JSON.parse(await executeTool('read_card', 'not json', ctx));
    expect(out.error).toContain('合法 JSON');
  });

  it('reports a missing id before touching the db', async () => {
    const out = JSON.parse(await executeTool('read_card', '{}', ctx));
    expect(out.error).toContain('缺少 id');
  });
});

describe('stage-aware tool permissions', () => {
  it('withholds book retrieval tools when no book is bound', () => {
    expect(isBookRetrievalTool('search_cards')).toBe(true);
    expect(isBookRetrievalTool('read_template')).toBe(false);
    const names = getAgentTools({ bookId: null, stageKey: 'work' }).map(
      item => item.function.name,
    );
    expect(names).toContain('read_template');
    expect(names).toContain('emit_cards');
    expect(names).toContain('ask_question');
    expect(names).not.toContain('search_cards');
    expect(names).not.toContain('list_cards');
    expect(names).not.toContain('list_categories');
    expect(names).not.toContain('read_card');
    expect(names).not.toContain('read_chapter');
  });

  it('offers the full tool set when a book is bound', () => {
    const names = getAgentTools({ bookId: 'b1', stageKey: 'work' }).map(
      item => item.function.name,
    );
    expect(names).toContain('search_cards');
    expect(names).toContain('read_card');
    expect(names).toContain('read_chapter');
  });

  it('rejects retrieval execution when no book is bound', async () => {
    const out = JSON.parse(
      await executeTool('search_cards', '{}', {
        db: {} as DB,
        bookId: null,
        stageKey: 'work',
      }),
    );
    expect(out.error).toContain('尚未绑定作品');
  });
});

describe('parseTextToolCalls', () => {
  it('parses the Qwen-style <function=…><parameter=…> markup', () => {
    const content =
      '方向明确，直接生成卡片。\n\n' +
      '<tool_call>\n<function=search_cards>\n<parameter=query>\n培育员 船长 幼苗\n</parameter>\n</function>\n</tool_call>';
    const calls = parseTextToolCalls(content);
    expect(calls).toHaveLength(1);
    expect(calls[0].function.name).toBe('search_cards');
    expect(JSON.parse(calls[0].function.arguments)).toEqual({ query: '培育员 船长 幼苗' });
  });

  it('parses the JSON <tool_call>{…}</tool_call> form', () => {
    const content =
      '<tool_call>{"name":"read_card","arguments":{"id":"c1"}}</tool_call>';
    const calls = parseTextToolCalls(content);
    expect(calls).toHaveLength(1);
    expect(calls[0].function.name).toBe('read_card');
    expect(JSON.parse(calls[0].function.arguments)).toEqual({ id: 'c1' });
  });

  it('returns nothing for plain text', () => {
    expect(parseTextToolCalls('就是一段普通回答，没有工具调用。')).toEqual([]);
  });
});

describe('stripToolCallMarkup', () => {
  it('removes a complete tool-call block, keeping the prose', () => {
    const content =
      '方向明确，直接生成卡片。\n\n' +
      '<tool_call>\n<function=search_cards>\n<parameter=query>\n培育员\n</parameter>\n</function>\n</tool_call>';
    expect(stripToolCallMarkup(content)).toBe('方向明确，直接生成卡片。');
  });

  it('truncates an unclosed opener left by a dropped stream tail', () => {
    expect(stripToolCallMarkup('好的\n<tool_call>\n<function=sear')).toBe('好的');
  });

  it('leaves plain text untouched', () => {
    expect(stripToolCallMarkup('就是一段普通回答。')).toBe('就是一段普通回答。');
  });
});

describe('agentResultFromTerminal', () => {
  it('recognizes terminal tools', () => {
    expect(isTerminalTool('emit_cards')).toBe(true);
    expect(isTerminalTool('ask_question')).toBe(true);
    expect(isTerminalTool('search_cards')).toBe(false);
  });

  it('converts emit_cards args into a cards result', () => {
    const result = agentResultFromTerminal(
      'emit_cards',
      JSON.stringify({ items: [{ categoryName: '人物', title: '程也', contentMd: '正文' }] }),
    );
    expect(result).toEqual({
      kind: 'cards',
      items: [{ categoryName: '人物', title: '程也', contentMd: '正文' }],
    });
  });

  it('converts ask_question args into a question result', () => {
    const result = agentResultFromTerminal(
      'ask_question',
      JSON.stringify({
        topic: '方向',
        question: '选哪个？',
        options: [{ label: 'A', recommended: true }, { label: 'B' }],
      }),
    );
    expect(result?.kind).toBe('question');
    if (result?.kind === 'question') {
      expect(result.question.question).toBe('选哪个？');
      expect(result.question.options).toHaveLength(2);
    }
  });

  it('returns null for empty emit_cards items or non-terminal tools', () => {
    expect(agentResultFromTerminal('emit_cards', JSON.stringify({ items: [] }))).toBeNull();
    expect(agentResultFromTerminal('search_cards', '{}')).toBeNull();
  });
});
