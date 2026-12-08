/**
 * @format
 */

import {
  applyCapabilityOverride,
  buildCardInstruction,
  getCapability,
  listChatPickerCapabilities,
  listMenuCapabilities,
} from '../src/lib/capabilities';

describe('capability registry', () => {
  it('looks up capabilities by key', () => {
    expect(getCapability('chat')?.name).toBe('默认对话');
    expect(getCapability('map_work')?.output).toBe('auto');
    expect(getCapability('card')?.name).toBe('卡片生成');
    expect(getCapability('nope')).toBeNull();
  });

  it('exposes the menu actions (polish / summary)', () => {
    expect(listMenuCapabilities().map(item => item.key)).toEqual(['polish', 'summary']);
  });

  it('offers only the default chat in the AI-Tab picker', () => {
    expect(listChatPickerCapabilities().map(item => item.key)).toEqual(['chat']);
  });

  it('builds a per-category card instruction with the module guide', () => {
    const text = buildCardInstruction('人物', 'character', false);
    expect(text).toContain('「人物」');
    expect(text).toContain('生成卡片');
    expect(text).toContain('【生成指引】');
    expect(buildCardInstruction('总纲', 'outline_overall', true)).toContain('生成文档');
  });

  it('merges a global override over prompt and model only', () => {
    const base = getCapability('map_work');
    if (!base) {
      throw new Error('missing capability');
    }
    const merged = applyCapabilityOverride(base, {
      prompt: '覆盖提示词',
      model: { max_tokens: 999 },
    });
    expect(merged.prompt).toBe('覆盖提示词');
    expect(merged.model).toEqual({ max_tokens: 999 });
    expect(merged.sources).toBe(base.sources);
  });

  it('keeps defaults when the override is empty', () => {
    const base = getCapability('summary');
    if (!base) {
      throw new Error('missing capability');
    }
    const merged = applyCapabilityOverride(base, { prompt: '  ' });
    expect(merged.prompt).toBe(base.prompt);
    expect(merged.model).toBe(base.model);
  });

  it('wires the stage-1 skeleton semantics into the map_work prompt', () => {
    const idea = getCapability('map_work');
    expect(idea?.name).toBe('导向');
    expect(idea?.prompt).toContain('骨架模板');
    expect(idea?.prompt).toContain('【生成指引】');
    expect(idea?.prompt).toContain('【框架速览】');
    expect(idea?.sources.map(source => ('key' in source ? source.key : source.kind))).toEqual([
      'work',
      'character',
      'world',
      'org',
      'place',
    ]);
  });

  it('defines the 总纲 stage capability with work + all characters', () => {
    const overall = getCapability('map_outline');
    expect(overall?.output).toBe('auto');
    expect(overall?.prompt).toContain('【对齐作品卡】');
    expect(overall?.prompt).toContain('全部人物卡');
    expect(overall?.sources).toEqual([
      { kind: 'template', key: 'outline_overall' },
      { kind: 'cards', key: 'work' },
      { kind: 'cards', key: 'character' },
    ]);
  });
});
