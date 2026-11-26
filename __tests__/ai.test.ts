/**
 * @format
 */

import {
  CARD_FORMAT_CONSTRAINT,
  assembleSystem,
  selectRelations,
} from '../src/ai/contextBuilder';
import { makeTitle, pickSessionToReuse } from '../src/ai/sessionUtils';
import {
  firstModel,
  inferProviderByBaseUrl,
  mergeExtra,
  parseExtra,
  parseModels,
  serializeModels,
} from '../src/lib/aiProviders';
import { bodyFor, parseModelsResponse } from '../src/lib/aiRequest';
import type { AiSessionRow } from '../src/db/types';

function sessionRow(overrides: Partial<AiSessionRow> = {}): AiSessionRow {
  return {
    id: 's1',
    book_id: 'b1',
    scene_id: null,
    ai_config_id: null,
    model: null,
    anchor_type: 'book',
    anchor_id: null,
    title: '未命名会话',
    system_snapshot: null,
    pinned: 0,
    unread: 0,
    draft: '',
    turn_count: 0,
    last_message_at: null,
    created_at: 1,
    updated_at: 1,
    ...overrides,
  };
}

describe('assembleSystem', () => {
  it('returns null for the default (scene-less) dialogue', () => {
    expect(assembleSystem({ scene: null, skeletons: [], cards: [] })).toBeNull();
  });

  it('keeps only the prompt for menu scenes', () => {
    const out = assembleSystem({
      scene: { system_prompt: '你是润色助手', type: 'menu', output_kind: 'text' },
      skeletons: ['## 模板正文'],
      cards: [
        { categoryName: '人物', title: '苏晚', content: '正文', relations: ['苏晚 - 李长风'] },
      ],
    });
    expect(out).toBe('你是润色助手');
    expect(out).not.toContain('## 模板');
    expect(out).not.toContain('## 上下文');
    expect(out).not.toContain('## 输出要求');
  });

  it('includes skeletons inside a fenced template section', () => {
    const out = assembleSystem({
      scene: { system_prompt: '生成卡片', type: 'card_gen', output_kind: 'text' },
      skeletons: ['## 基础\n- 身份：', '## 外貌'],
      cards: [],
    });
    expect(out).toContain('## 模板');
    expect(out).toContain('```\n## 基础\n- 身份：\n\n## 外貌\n```');
    expect(out).not.toContain('## 上下文');
  });

  it('groups cards by category and puts relations after the category cards', () => {
    const out = assembleSystem({
      scene: { system_prompt: '生成卡片', type: 'card_gen', output_kind: 'text' },
      skeletons: [],
      cards: [
        {
          categoryName: '人物',
          title: '苏晚',
          content: '### 苏晚',
          relations: ['苏晚 - 李长风 | 师徒'],
        },
        {
          categoryName: '人物',
          title: '李长风',
          content: '### 李长风',
          relations: ['苏晚 - 李长风 | 师徒'],
        },
        {
          categoryName: '地点',
          title: '落雁城',
          content: '### 落雁城',
          relations: [],
        },
      ],
    });
    expect(out).toContain('## 上下文');
    expect(out).toContain('## 人物');
    expect(out).toContain('### 苏晚');
    expect(out).toContain('### 李长风');
    expect(out).toContain('### 人物 · 关系');
    expect(out).toContain('苏晚 - 李长风 | 师徒');
    expect(out).toContain('## 地点');
    expect(out).not.toContain('### 地点 · 关系');
  });

  it('appends the JSON constraint only for cards output', () => {
    const textOut = assembleSystem({
      scene: { system_prompt: '生成', type: 'card_gen', output_kind: 'text' },
      skeletons: [],
      cards: [],
    });
    const cardsOut = assembleSystem({
      scene: { system_prompt: '生成', type: 'card_gen', output_kind: 'cards' },
      skeletons: [],
      cards: [],
    });
    expect(textOut).not.toContain('## 输出要求');
    expect(cardsOut).toContain(CARD_FORMAT_CONSTRAINT);
  });
});

describe('selectRelations', () => {
  it('keeps only lines touching bound card titles', () => {
    const text = [
      '苏晚 -> 李长风 | 师徒',
      '李长风 - 落雁城',
      '无关 -> 其他',
    ].join('\n');
    expect(selectRelations(text, ['苏晚', '李长风'])).toEqual([
      '苏晚 -> 李长风 | 师徒',
      '李长风 - 落雁城',
    ]);
  });

  it('returns an empty list when nothing matches', () => {
    expect(selectRelations('甲 -> 乙', ['丙'])).toEqual([]);
    expect(selectRelations('', ['丙'])).toEqual([]);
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

describe('pickSessionToReuse', () => {
  it('returns null when there is no empty session', () => {
    expect(pickSessionToReuse(null, 'scene-1')).toBeNull();
  });

  it('keeps the empty session scene when already chosen', () => {
    const empty = sessionRow({ scene_id: 'scene-1' });
    const result = pickSessionToReuse(empty, 'scene-2');
    expect(result?.sceneId).toBe('scene-1');
    expect(result?.changed).toBe(false);
  });

  it('fills in a preset scene when the empty session has none', () => {
    const result = pickSessionToReuse(sessionRow(), 'scene-2');
    expect(result?.sceneId).toBe('scene-2');
    expect(result?.changed).toBe(true);
    expect(result?.session.scene_id).toBe('scene-2');
  });

  it('leaves the scene null when no preset is given', () => {
    const result = pickSessionToReuse(sessionRow(), null);
    expect(result?.sceneId).toBeNull();
    expect(result?.changed).toBe(false);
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

  it('resolves the primary model (first listed, else legacy model)', () => {
    expect(firstModel({ model: 'b', models_json: '["a","b"]' })).toBe('a');
    expect(firstModel({ model: 'b', models_json: '[]' })).toBe('b');
    expect(firstModel({ model: '', models_json: '[]' })).toBe('');
  });
});
