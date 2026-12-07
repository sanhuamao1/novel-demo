/**
 * @format
 */

import {
  applyCapabilityOverride,
  getCapability,
  listChatPickerCapabilities,
  listGeneratorCapabilities,
  listMenuCapabilities,
} from '../src/lib/capabilities';

describe('capability registry', () => {
  it('looks up capabilities by key', () => {
    expect(getCapability('chat')?.name).toBe('默认对话');
    expect(getCapability('idea')?.output).toBe('auto');
    expect(getCapability('nope')).toBeNull();
  });

  it('exposes the menu actions (polish / summary)', () => {
    expect(listMenuCapabilities().map(item => item.key)).toEqual(['polish', 'summary']);
  });

  it('exposes the card generators', () => {
    expect(listGeneratorCapabilities().map(item => item.key)).toEqual([
      'character',
      'place',
      'org',
      'item',
    ]);
  });

  it('offers only opted-in capabilities in the AI-Tab picker', () => {
    expect(listChatPickerCapabilities().map(item => item.key)).toEqual([
      'chat',
      'character',
    ]);
  });

  it('merges a global override over prompt and model only', () => {
    const base = getCapability('character');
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

  it('wires the stage-1 skeleton semantics into the idea prompt', () => {
    const idea = getCapability('idea');
    expect(idea?.name).toBe('导向');
    expect(idea?.prompt).toContain('骨架模板');
    expect(idea?.prompt).toContain('【生成指引】');
    expect(idea?.prompt).toContain('【框架速览】');
    expect(idea?.sources.map(source => ('key' in source ? source.key : source.kind))).toEqual([
      'work',
      'character',
    ]);

    for (const key of ['character', 'place', 'org', 'item']) {
      expect(getCapability(key)?.prompt).toContain('骨架模板');
    }
    // The character guide (moved into its card module) now feeds the generator.
    expect(getCapability('character')?.prompt).toContain('【生成指引】');
    expect(getCapability('place')?.prompt).toContain('【生成指引】');
  });

  it('defines the 总纲 stage capability with work + all characters', () => {
    const overall = getCapability('outline_overall');
    expect(overall?.kind).toBe('stage');
    expect(overall?.prompt).toContain('【对齐作品卡】');
    expect(overall?.prompt).toContain('全部人物卡');
    expect(overall?.sources).toEqual([
      { kind: 'template', key: 'outline_overall' },
      { kind: 'cards', key: 'work' },
      { kind: 'cards', key: 'character' },
    ]);
  });
});
