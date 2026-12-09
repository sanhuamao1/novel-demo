/**
 * @format
 */

import { assembleSystem, protocolForOutput } from '../src/ai/contextBuilder';
import { makeTitle } from '../src/ai/sessionUtils';
import {
  inferProviderByBaseUrl,
  mergeExtra,
  parseExtra,
  parseModels,
  serializeModels,
} from '../src/lib/aiProviders';
import { bodyFor, parseModelsResponse } from '../src/lib/aiRequest';

describe('assembleSystem', () => {
  it('returns null when there is no prompt, related content or protocol', () => {
    expect(assembleSystem({ prompt: null })).toBeNull();
    expect(assembleSystem({ prompt: '' })).toBeNull();
  });

  it('replaces card and template refs with their names in the body', () => {
    const out = assembleSystem({
      prompt: '参考 [[c:item1234|苏晚]] 与 [[t:preset_tpl_character|人物]]。',
    });
    expect(out).toBe('参考 苏晚 与 人物。');
    expect(out).not.toContain('## 关联内容');
    expect(out).not.toContain('## 输出要求');
  });

  it('renders card content under 关联内容 and templates under 骨架模板, fenced', () => {
    const out = assembleSystem({
      prompt: '生成卡片',
      related: [
        { kind: 'card', label: '人物 · 苏晚', content: '人物正文，见 [[c:char2|李长风]]。' },
        { kind: 'template', label: '模板 · 人物', content: '## 基础\n- 身份：' },
        { kind: 'card', label: '地点 · 落雁城', content: '地点正文' },
      ],
    });

    expect(out).not.toBeNull();
    const text = out ?? '';
    expect(text).toContain('## 关联内容');
    expect(text).toContain('## 骨架模板');
    expect(text).toContain('### 人物 · 苏晚');
    expect(text).toContain('### 地点 · 落雁城');
    // Template label lives in the 骨架模板 section, fenced so its own `##` headings
    // don't collide with the outer structure.
    expect(text).toContain('### 模板 · 人物');
    expect(text).toContain('```\n人物正文，见 李长风。\n```');
    expect(text).toContain('```\n## 基础\n- 身份：\n```');

    // Card content precedes the template section.
    expect(text.indexOf('### 人物 · 苏晚')).toBeLessThan(text.indexOf('## 骨架模板'));
    expect(text.indexOf('## 骨架模板')).toBeLessThan(text.indexOf('### 模板 · 人物'));
  });

  it('drops related blocks whose content is empty', () => {
    const text =
      assembleSystem({
        prompt: '生成',
        related: [{ kind: 'template', label: '模板 · 人物', content: '   ' }],
      }) ?? '';
    expect(text).toBe('生成');
  });

  it('extends the fence when content contains backticks', () => {
    const text =
      assembleSystem({
        prompt: '生成',
        related: [{ kind: 'card', label: '人物 · 甲', content: '```\ncode\n```' }],
      }) ?? '';
    expect(text).toContain('````\n```\ncode\n```\n````');
  });

  it('appends a single output requirement section from the protocol', () => {
    const out =
      assembleSystem({
        prompt: '生成',
        protocol: '只输出正文。',
      }) ?? '';
    expect(out).toContain('## 输出要求\n只输出正文。');
    expect(out.match(/## 输出要求/g)).toHaveLength(1);
  });

  it('maps capability output types to protocols', () => {
    // text → plain text only, no card rules.
    expect(protocolForOutput('text')).toContain('纯文本');
    expect(protocolForOutput('text')).not.toContain('卡片格式');
    // auto → schema + card rules + routing (can take text / question / cards).
    const auto = protocolForOutput('auto') ?? '';
    expect(auto).toContain('卡片格式');
    expect(auto).toContain('按用户需求选择输出形态');
    expect(auto).toContain('先用 question 追问');
    expect(auto).toContain('分类必须与 item.categoryName 一致');
    // cards → schema + card rules + forced cards instruction.
    const cards = protocolForOutput('cards') ?? '';
    expect(cards).toContain('卡片格式');
    expect(cards).toContain('必须输出一个 cards JSON');
    expect(cards).not.toContain('按用户需求选择输出形态');
    // cards_question → cards by default, one question only when the direction is missing.
    const cardsQuestion = protocolForOutput('cards_question') ?? '';
    expect(cardsQuestion).toContain('卡片格式');
    expect(cardsQuestion).toContain('必须输出一个 cards JSON');
    expect(cardsQuestion).toContain('question JSON 追问最关键的一点');
    expect(cardsQuestion).not.toContain('其余情况用自然语言回答');
    expect(cardsQuestion).toContain('禁止直接输出 [...] 数组');
  });
});

describe('makeTitle', () => {
  it('uses the first non-empty line', () => {
    expect(makeTitle('  第一行\n第二行')).toBe('第一行');
  });

  it('truncates past 20 characters', () => {
    const long = '一'.repeat(25);
    expect(makeTitle(long)).toHaveLength(20);
  });

  it('falls back for blank input', () => {
    expect(makeTitle('   ')).toBe('未命名会话');
    expect(makeTitle('\n\n')).toBe('未命名会话');
  });
});

describe('inferProviderByBaseUrl', () => {
  it('matches the locked presets (trailing slash insensitive)', () => {
    expect(inferProviderByBaseUrl('https://api.deepseek.com')).toBe('deepseek');
    expect(inferProviderByBaseUrl('https://api.deepseek.com/')).toBe('deepseek');
    expect(inferProviderByBaseUrl('https://api.agnes-ai.cn/v1/')).toBe('agnes');
  });

  it('falls back to custom for unknown or empty urls', () => {
    expect(inferProviderByBaseUrl('https://example.com/v1')).toBe('custom');
    expect(inferProviderByBaseUrl('   ')).toBe('custom');
  });
});

describe('parseExtra / mergeExtra', () => {
  it('parses an empty or malformed extra_json to an empty object', () => {
    expect(parseExtra('')).toEqual({});
    expect(parseExtra('{}')).toEqual({});
    expect(parseExtra('not json')).toEqual({});
  });

  it('keeps headers while writing top_p for a custom provider', () => {
    const base = parseExtra(JSON.stringify({ headers: { 'X-Trace': '1' } }));
    const merged = mergeExtra(base, {
      provider: 'custom',
      topP: '0.9',
      thinkingEnabled: true,
      reasoningEffort: 'high',
    });
    expect(merged.provider).toBe('custom');
    expect(merged.headers).toEqual({ 'X-Trace': '1' });
    expect(merged.body).toEqual({ top_p: 0.9 });
  });

  it('adds thinking and reasoning_effort only for DeepSeek', () => {
    const deepseek = mergeExtra({}, {
      provider: 'deepseek',
      topP: '',
      thinkingEnabled: true,
      reasoningEffort: 'low',
    });
    expect(deepseek.body).toEqual({
      thinking: { type: 'enabled' },
      reasoning_effort: 'low',
    });

    const agnes = mergeExtra({}, {
      provider: 'agnes',
      topP: '',
      thinkingEnabled: true,
      reasoningEffort: 'high',
    });
    expect(agnes.body).toBeUndefined();

    const disabled = mergeExtra({}, {
      provider: 'deepseek',
      topP: '',
      thinkingEnabled: false,
      reasoningEffort: 'high',
    });
    expect(disabled.body).toEqual({ thinking: { type: 'disabled' } });
  });
});

describe('bodyFor', () => {
  const baseConfig = {
    base_url: 'https://api.deepseek.com',
    api_key: 'sk-test',
    model: 'deepseek-flash',
    temperature: 0.8,
    max_tokens: 2048,
  };
  const messages = [{ role: 'user' as const, content: 'hi' }];

  it('merges top_p and thinking into the request body', () => {
    const body = JSON.parse(
      bodyFor(
        {
          ...baseConfig,
          extra_json: JSON.stringify({
            provider: 'deepseek',
            body: { top_p: 0.9, thinking: { type: 'enabled' }, reasoning_effort: 'max' },
          }),
        },
        messages,
        true,
      ),
    );
    expect(body.top_p).toBe(0.9);
    expect(body.thinking).toEqual({ type: 'enabled' });
    expect(body.reasoning_effort).toBe('max');
    expect(body.model).toBe('deepseek-flash');
    expect(body.stream).toBe(true);
  });

  it('omits top_p when the extra body has none', () => {
    const body = JSON.parse(
      bodyFor({ ...baseConfig, extra_json: '{}' }, messages, false),
    );
    expect(body.top_p).toBeUndefined();
    expect(body.thinking).toBeUndefined();
    expect(body.stream).toBe(false);
  });

  it('never lets extra body override core fields', () => {
    const body = JSON.parse(
      bodyFor(
        {
          ...baseConfig,
          extra_json: JSON.stringify({ body: { model: 'hacked', stream: false } }),
        },
        messages,
        true,
      ),
    );
    expect(body.model).toBe('deepseek-flash');
    expect(body.stream).toBe(true);
  });
});

describe('parseModelsResponse', () => {
  it('extracts unique model ids', () => {
    expect(
      parseModelsResponse({
        data: [{ id: 'a' }, { id: 'b' }, { id: 'a' }, { name: 'c' }],
      }),
    ).toEqual(['a', 'b', 'c']);
  });

  it('returns an empty list for malformed payloads', () => {
    expect(parseModelsResponse(null)).toEqual([]);
    expect(parseModelsResponse({ data: 'nope' })).toEqual([]);
  });
});

describe('model list helpers', () => {
  it('parses and de-duplicates models_json', () => {
    expect(parseModels('["a","b","a",""]')).toEqual(['a', 'b']);
    expect(parseModels('')).toEqual([]);
    expect(parseModels('not json')).toEqual([]);
  });

  it('serializes a trimmed, de-duplicated list', () => {
    expect(serializeModels([' a ', 'a', 'b', ''])).toBe('["a","b"]');
  });
});
