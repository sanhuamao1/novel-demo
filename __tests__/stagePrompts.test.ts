/**
 * @format
 */

import {
  STAGE1_SETUP_DEF,
  STAGE1_SETUP_PROMPT,
  STAGE2_CHARACTER_DEF,
  STAGE2_CHARACTER_PROMPT,
  STAGE4_OUTLINE_DEF,
  STAGE4_OUTLINE_PROMPT,
  STAGE_WORLD_DEF,
  STAGE_WORLD_PROMPT,
} from '../src/lib/stagePrompts';

describe('stage ① (作品 + 核心人物) prompt', () => {
  it('targets both the 作品 and 人物 categories', () => {
    expect(STAGE1_SETUP_PROMPT).toContain('「作品」');
    expect(STAGE1_SETUP_PROMPT).toContain('「人物」');
    expect(STAGE1_SETUP_PROMPT).toContain('emit_cards');
  });

  it('keeps the protagonist / core-cast counts', () => {
    expect(STAGE1_SETUP_PROMPT).toContain('主角 1–2 张');
    expect(STAGE1_SETUP_PROMPT).toContain('核心角色 1–3 张');
    expect(STAGE1_SETUP_PROMPT).toContain('单主角还是双主角');
  });

  it('injects the shared generation rules exactly once', () => {
    expect(STAGE1_SETUP_PROMPT.split('【通用生成原则】')).toHaveLength(2);
  });

  it('injects both generation guides', () => {
    expect(STAGE1_SETUP_PROMPT).toContain('【标题规范】');
    expect(STAGE1_SETUP_PROMPT).toContain('【主驱动判断】');
    expect(STAGE1_SETUP_PROMPT).toContain('角色类型判断');
    expect(STAGE1_SETUP_PROMPT).toContain('内容深度控制');
  });

  it('tells the model the work card title is the book title', () => {
    expect(STAGE1_SETUP_PROMPT).toContain('作品卡的 title 写这本书的正式书名');
    expect(STAGE1_SETUP_PROMPT).toContain('禁止写成「作品」「作品卡」「未命名」');
  });

  it('spells out the real skeleton template key for each product', () => {
    expect(STAGE1_SETUP_PROMPT).toContain('骨架模板 key：work');
    expect(STAGE1_SETUP_PROMPT).toContain('骨架模板 key：character');
    expect(STAGE1_SETUP_PROMPT).not.toContain('骨架模板 key：works');
  });

  it('does not carry legacy card-id ref rules', () => {
    expect(STAGE1_SETUP_PROMPT).not.toContain('【卡片ID】');
    expect(STAGE1_SETUP_PROMPT).not.toContain('[[c:');
    expect(STAGE1_SETUP_PROMPT).not.toContain('待分配');
  });

  it('does not include the removed stage extras', () => {
    expect(STAGE1_SETUP_PROMPT).not.toContain('【产出顺序】');
    expect(STAGE1_SETUP_PROMPT).not.toContain('【关系】');
    expect(STAGE1_SETUP_PROMPT).not.toContain('【阶段边界】');
  });

  it('includes the stage title and role', () => {
    expect(STAGE1_SETUP_PROMPT).toContain(STAGE1_SETUP_DEF.title);
    expect(STAGE1_SETUP_PROMPT).toContain(STAGE1_SETUP_DEF.role);
  });

  it('does not embed any body template headings', () => {
    // Templates come from the skeleton injection, never the stage prompt.
    expect(STAGE1_SETUP_PROMPT).not.toContain('## 一、基础标识');
    expect(STAGE1_SETUP_PROMPT).not.toContain('## 一、角色封面');
  });
});

describe('stage ② (故事基础建设) prompt', () => {
  it('targets the 世界观 / 地点 / 组织 categories with its title and role', () => {
    expect(STAGE_WORLD_PROMPT).toContain('「世界观」');
    expect(STAGE_WORLD_PROMPT).toContain('「地点」');
    expect(STAGE_WORLD_PROMPT).toContain('「组织」');
    expect(STAGE_WORLD_PROMPT).toContain(STAGE_WORLD_DEF.title);
    expect(STAGE_WORLD_PROMPT).toContain(STAGE_WORLD_DEF.role);
  });

  it('marks 地点 and 组织 as optional', () => {
    expect(STAGE_WORLD_PROMPT).toContain('可选');
  });

  it('injects the shared generation rules exactly once', () => {
    expect(STAGE_WORLD_PROMPT.split('【通用生成原则】')).toHaveLength(2);
  });

  it('injects the world/place/org generation guides', () => {
    expect(STAGE_WORLD_PROMPT).toContain('【任务目标】');
    expect(STAGE_WORLD_PROMPT).toContain('地点卡');
    expect(STAGE_WORLD_PROMPT).toContain('生成组织卡');
  });

  it('spells out the skeleton template keys', () => {
    expect(STAGE_WORLD_PROMPT).toContain('骨架模板 key：world');
    expect(STAGE_WORLD_PROMPT).toContain('骨架模板 key：place');
    expect(STAGE_WORLD_PROMPT).toContain('骨架模板 key：org');
  });

  it('does not embed any body template headings', () => {
    expect(STAGE_WORLD_PROMPT).not.toContain('## 一、世界基本定位');
    expect(STAGE_WORLD_PROMPT).not.toContain('## 一、组织概况');
  });
});

describe('legacy stage ② (核心人物) prompt', () => {
  it('targets only the 人物 category with its title and role', () => {
    expect(STAGE2_CHARACTER_PROMPT).toContain('「人物」');
    expect(STAGE2_CHARACTER_PROMPT).not.toContain('「作品」一张');
    expect(STAGE2_CHARACTER_PROMPT).toContain(STAGE2_CHARACTER_DEF.title);
    expect(STAGE2_CHARACTER_PROMPT).toContain(STAGE2_CHARACTER_DEF.role);
  });

  it('keeps the protagonist / core-cast counts', () => {
    expect(STAGE2_CHARACTER_PROMPT).toContain('主角 1–2 张');
    expect(STAGE2_CHARACTER_PROMPT).toContain('核心角色 2–4 张');
    expect(STAGE2_CHARACTER_PROMPT).toContain('单主角还是双主角');
  });

  it('injects the character guide', () => {
    expect(STAGE2_CHARACTER_PROMPT).toContain('角色类型判断');
    expect(STAGE2_CHARACTER_PROMPT).toContain('内容深度控制');
  });

  it('keeps relations at their initial state', () => {
    expect(STAGE2_CHARACTER_PROMPT).toContain('【关系】');
    expect(STAGE2_CHARACTER_PROMPT).toContain('初始状态');
  });

  it('does not embed the character body template', () => {
    expect(STAGE2_CHARACTER_PROMPT).not.toContain('## 一、角色封面');
  });

  it('does not carry stage-① card-id rules', () => {
    expect(STAGE2_CHARACTER_PROMPT).not.toContain('【卡片ID】');
  });
});

describe('stage ④ (总纲) prompt', () => {
  it('targets the 总纲 category with its title and role', () => {
    expect(STAGE4_OUTLINE_PROMPT).toContain('「总纲」');
    expect(STAGE4_OUTLINE_PROMPT).toContain(STAGE4_OUTLINE_DEF.title);
    expect(STAGE4_OUTLINE_PROMPT).toContain(STAGE4_OUTLINE_DEF.role);
  });

  it('injects the outline_overall guide', () => {
    expect(STAGE4_OUTLINE_PROMPT).toContain('对齐作品卡');
  });

  it('does not embed the outline body template headings', () => {
    expect(STAGE4_OUTLINE_PROMPT).not.toContain('## 一、核心坐标');
  });

  it('does not carry stage-① card-id rules', () => {
    expect(STAGE4_OUTLINE_PROMPT).not.toContain('【卡片ID】');
  });
});
