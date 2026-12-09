/**
 * @format
 */

import {
  STAGE1_DEF,
  STAGE1_WORK_PROMPT,
  STAGE2_CHARACTER_DEF,
  STAGE2_CHARACTER_PROMPT,
  STAGE5_OUTLINE_DEF,
  STAGE5_OUTLINE_PROMPT,
} from '../src/lib/stagePrompts';

describe('stage ① (作品卡) prompt', () => {
  it('only targets the 作品 category', () => {
    expect(STAGE1_WORK_PROMPT).toContain('「作品」');
    expect(STAGE1_WORK_PROMPT).not.toContain('「人物」');
    expect(STAGE1_WORK_PROMPT).not.toContain('「世界观」');
    expect(STAGE1_WORK_PROMPT).not.toContain('「组织」');
    expect(STAGE1_WORK_PROMPT).not.toContain('「地点」');
    expect(STAGE1_WORK_PROMPT).toContain('cards JSON');
  });

  it('leaves routing and section guidance to the skeleton and output rules', () => {
    // 骨架与 MODE_AUTO 已经覆盖这些约束，阶段 extra 不再重复。
    expect(STAGE1_WORK_PROMPT).not.toContain('【核心方向】');
    expect(STAGE1_WORK_PROMPT).not.toContain('【阶段边界】');
    // 追问机制由运行时 MODE_AUTO 承担，阶段提示词不再重复。
    expect(STAGE1_WORK_PROMPT).not.toContain('【提问】');
    expect(STAGE1_WORK_PROMPT).not.toContain('一次只问一个最关键维度');
  });

  it('injects the work guide', () => {
    expect(STAGE1_WORK_PROMPT).toContain('【标题规范】');
    expect(STAGE1_WORK_PROMPT).toContain('【主驱动判断】');
  });

  it('tells the model the work card title is the book title', () => {
    expect(STAGE1_WORK_PROMPT).toContain('作品卡的 title 写这本书的正式书名');
    expect(STAGE1_WORK_PROMPT).toContain('禁止写成「作品」「作品卡」「未命名」');
  });

  it('includes the stage title and role', () => {
    expect(STAGE1_WORK_PROMPT).toContain(STAGE1_DEF.title);
    expect(STAGE1_WORK_PROMPT).toContain(STAGE1_DEF.role);
  });

  it('does not embed any body template headings', () => {
    // Templates come from the skeleton injection, never the stage prompt.
    expect(STAGE1_WORK_PROMPT).not.toContain('## 一、基础标识');
  });
});

describe('stage ② (核心人物) prompt', () => {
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
});

describe('stage ⑤ (总纲) prompt', () => {
  it('targets the 总纲 category with its title and role', () => {
    expect(STAGE5_OUTLINE_PROMPT).toContain('「总纲」');
    expect(STAGE5_OUTLINE_PROMPT).toContain(STAGE5_OUTLINE_DEF.title);
    expect(STAGE5_OUTLINE_PROMPT).toContain(STAGE5_OUTLINE_DEF.role);
  });

  it('injects the outline_overall guide', () => {
    expect(STAGE5_OUTLINE_PROMPT).toContain('【对齐作品卡】');
  });

  it('does not embed the outline body template headings', () => {
    expect(STAGE5_OUTLINE_PROMPT).not.toContain('## 一、核心坐标');
  });
});
