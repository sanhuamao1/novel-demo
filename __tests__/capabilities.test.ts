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
import { TERMINAL_TOOLS } from '../src/ai/tools';

describe('card output rules', () => {
  const emitCards = TERMINAL_TOOLS.find(item => item.function.name === 'emit_cards');
  const description = emitCards?.function.description ?? '';

  it('tells the model to write names as plain text, not [[c:…]] placeholders', () => {
    expect(description).toContain('直接写其名称');
    expect(description).toContain('待分配');
    expect(description).not.toContain('【卡片ID分配】');
  });
});

describe('capability registry', () => {
  it('looks up capabilities by key', () => {
    expect(getCapability('chat')?.name).toBe('默认对话');
    expect(getCapability('map_work')?.kind).toBe('agent');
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
    expect(text).toContain('内容深度控制');
    expect(text).toContain('只给出一个');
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

  it('wires the work + character skeletons into the stage-① capability', () => {
    const setup = getCapability('map_work');
    expect(setup?.name).toBe('导向·作品与人物');
    expect(setup?.kind).toBe('agent');
    expect(setup?.prompt).toContain('read_template');
    expect(setup?.prompt).toContain('【标题规范】');
    expect(setup?.prompt).toContain('【主驱动判断】');
    expect(setup?.prompt).toContain('角色类型判断');
  });

  it('wires the world/place/org skeletons into stage-② (故事基础建设)', () => {
    const world = getCapability('map_world');
    expect(world?.name).toBe('导向·故事基础建设');
    expect(world?.kind).toBe('agent');
    expect(world?.prompt).toContain('第二阶段：故事基础建设');
    expect(world?.prompt).toContain('「世界观」');
    expect(world?.prompt).toContain('「地点」');
    expect(world?.prompt).toContain('「组织」');
    expect(world?.prompt).toContain('【任务目标】');
  });

  it('keeps the retired stage-② capability for history', () => {
    const cast = getCapability('map_character');
    expect(cast?.kind).toBe('agent');
    expect(cast?.prompt).toContain('角色类型判断');
    expect(cast?.prompt).toContain('主角 1–2 张');
  });

  it('keeps the 总纲 capability ready for the later stage', () => {
    const overall = getCapability('map_outline');
    expect(overall?.kind).toBe('agent');
    expect(overall?.prompt).toContain('第四阶段：全书规划');
    expect(overall?.prompt).toContain('【服从作品卡】');
    expect(overall?.prompt).toContain('全部人物卡');
  });
});

