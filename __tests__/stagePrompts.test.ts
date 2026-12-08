/**
 * @format
 */

import { STAGE1_DEF, STAGE1_WORK_PROMPT, STAGE2_DEF, STAGE2_WORK_PROMPT } from '../src/lib/stagePrompts';

describe('buildStagePrompt', () => {
  it('lists every product category with its note', () => {
    expect(STAGE1_WORK_PROMPT).toContain('「作品」');
    expect(STAGE1_WORK_PROMPT).toContain('「人物」');
    expect(STAGE1_WORK_PROMPT).toContain('主角 1–2 张');
    expect(STAGE1_WORK_PROMPT).toContain('核心角色 2–4 张');
    expect(STAGE1_WORK_PROMPT).toContain('单主角还是双主角');
    expect(STAGE1_WORK_PROMPT).toContain('cards JSON');
  });

  it('adds world / org / place as optional products', () => {
    expect(STAGE1_WORK_PROMPT).toContain('「世界观」');
    expect(STAGE1_WORK_PROMPT).toContain('「组织」');
    expect(STAGE1_WORK_PROMPT).toContain('「地点」');
    expect(STAGE1_WORK_PROMPT).toContain('（可选：按故事需要判断，不必强出）');
    expect(STAGE1_WORK_PROMPT).toContain('【可选设定卡】');
  });

  it('keeps the core-direction checklist but leaves routing to MODE_AUTO', () => {
    expect(STAGE1_WORK_PROMPT).toContain('【核心方向】');
    expect(STAGE1_WORK_PROMPT).toContain('主角身份与核心困境');
    // 追问机制由运行时 MODE_AUTO 承担，阶段提示词不再重复。
    expect(STAGE1_WORK_PROMPT).not.toContain('【提问】');
    expect(STAGE1_WORK_PROMPT).not.toContain('一次只问一个最关键维度');
  });

  it('injects the guides of each referenced module', () => {
    // work guide contains the framework overview; character guide the depth rules.
    expect(STAGE1_WORK_PROMPT).toContain('【框架速览】');
    expect(STAGE1_WORK_PROMPT).toContain('【内容深度】');
  });

  it('tells the model the work card title is the book title', () => {
    expect(STAGE1_WORK_PROMPT).toContain('作品卡的 title 写这本书的书名');
    expect(STAGE1_WORK_PROMPT).toContain('禁止写成「作品」「作品卡」');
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

describe('stage ② (总纲) prompt', () => {
  it('targets the 总纲 category with its title and role', () => {
    expect(STAGE2_WORK_PROMPT).toContain('「总纲」');
    expect(STAGE2_WORK_PROMPT).toContain(STAGE2_DEF.title);
    expect(STAGE2_WORK_PROMPT).toContain(STAGE2_DEF.role);
  });

  it('injects the outline_overall guide', () => {
    expect(STAGE2_WORK_PROMPT).toContain('【对齐作品卡】');
  });

  it('does not embed the outline body template headings', () => {
    expect(STAGE2_WORK_PROMPT).not.toContain('## 一、核心坐标');
  });
});
