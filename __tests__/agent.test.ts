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
