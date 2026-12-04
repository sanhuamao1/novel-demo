/**
 * @format
 */

import {
  applyCapabilityOverride,
  getCapability,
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

  it('wires the skeleton semantics into idea and generator prompts', () => {
    const idea = getCapability('idea');
    expect(idea?.prompt).toContain('骨架模板');
    expect(idea?.prompt).toContain('最多问 4 个问题');
    expect(idea?.prompt).toContain('禁止旁白');
    expect(idea?.sources).toHaveLength(10);

    for (const key of ['character', 'place', 'org', 'item']) {
      expect(getCapability(key)?.prompt).toContain('骨架模板');
    }
  });
});
