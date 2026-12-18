/**
 * @format
 */

import {
  applyCapabilityOverride,
  getCapability,
  listMenuCapabilities,
} from '../src/lib/capabilities';
import { TERMINAL_TOOLS } from '../src/ai/tools';
import { buildCardGenerationPrompt, buildCategoryGeneratePrefill } from '../src/lib/categoryPrompt';

describe('card output rules', () => {
  const emitCards = TERMINAL_TOOLS.find(item => item.function.name === 'emit_cards');
  const description = emitCards?.function.description ?? '';

  it('tells the model to write names as plain text, not [[c:…]] placeholders', () => {
    expect(description).toContain('title 只写名称本身');
    expect(description).not.toContain('[[c:');
    expect(description).not.toContain('【卡片ID分配】');
  });

  it('tells the model to ignore the ```guide block when writing the body', () => {
    expect(description).toContain('```guide');
  });
});

describe('capability registry', () => {
  it('only exposes chat / polish / summary', () => {
    expect(getCapability('chat')?.name).toBe('默认对话');
    expect(getCapability('polish')?.kind).toBe('text');
    expect(getCapability('summary')?.kind).toBe('text');
    // Stages are no longer capabilities.
    expect(getCapability('map_work')).toBeNull();
    expect(getCapability('card')).toBeNull();
    expect(getCapability('nope')).toBeNull();
  });

  it('exposes the menu actions (polish / summary)', () => {
    expect(listMenuCapabilities().map(item => item.key)).toEqual(['polish', 'summary']);
  });

  it('merges a global override over prompt and model only', () => {
    const base = getCapability('polish');
    if (!base) {
      throw new Error('missing capability');
    }
    const merged = applyCapabilityOverride(base, {
      prompt: '覆盖提示词',
      model: { max_tokens: 999 },
    });
    expect(merged.prompt).toBe('覆盖提示词');
    expect(merged.model).toEqual({ max_tokens: 999 });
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
});

describe('card generation prompt', () => {
  it('points a preset category at its skeleton key and names the category', () => {
    const text = buildCardGenerationPrompt({
      categoryName: '人物',
      templateRef: { kind: 'key', value: 'character' },
      isDocument: false,
      mode: 'create',
    });
    expect(text).toContain('「人物」');
    expect(text).toContain('生成一张卡片');
    expect(text).toContain('key 为「character」');
    expect(text).toContain('emit_cards');
    expect(text).toContain('read_template');
  });

  it('reads a custom category template by id', () => {
    const text = buildCardGenerationPrompt({
      categoryName: '宗门',
      templateRef: { kind: 'id', value: 'tpl_1' },
      isDocument: false,
      mode: 'edit',
    });
    expect(text).toContain('id 传「tpl_1」');
    expect(text).toContain('read_card');
  });

  it('derives the template reference from a category row', () => {
    expect(
      buildCategoryGeneratePrefill({
        name: '人物',
        key: 'character',
        card_template_id: 'tpl_1',
        view: 'card',
      }),
    ).toContain('key 为「character」');

    expect(
      buildCategoryGeneratePrefill({
        name: '宗门',
        key: null,
        card_template_id: 'tpl_1',
        view: 'card',
      }),
    ).toContain('id 传「tpl_1」');
  });
});
