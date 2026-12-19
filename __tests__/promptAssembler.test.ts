import { assembleAgentSystem, assemblePromptParts } from '../src/ai/promptAssembler';

describe('prompt assembly', () => {
  it('assembles agent sections in a stable priority order', () => {
    const prompt = assembleAgentSystem({
      workspace: 'WORKSPACE_RULES',
      capabilityPrompt: 'CAPABILITY_RULES',
      sessionInstruction: 'SESSION_INSTRUCTION',
      instructionLabel: '阶段指令',
    });

    const coreIndex = prompt.indexOf('## 核心协作规则');
    const workspaceIndex = prompt.indexOf('WORKSPACE_RULES');
    const capabilityIndex = prompt.indexOf('## 当前能力要求');
    const instructionIndex = prompt.indexOf('## 阶段指令');

    expect(coreIndex).toBeGreaterThanOrEqual(0);
    expect(coreIndex).toBeLessThan(workspaceIndex);
    expect(workspaceIndex).toBeLessThan(capabilityIndex);
    expect(capabilityIndex).toBeLessThan(instructionIndex);
  });

  it('omits empty optional sections without leaving empty headings', () => {
    const prompt = assembleAgentSystem({
      workspace: 'WORKSPACE_RULES',
      capabilityPrompt: '  ',
      sessionInstruction: null,
    });

    expect(prompt).toContain('WORKSPACE_RULES');
    expect(prompt).not.toContain('## 当前能力要求');
    expect(prompt).not.toContain('## 当前会话指令');
  });

  it('keeps the skeleton responsibility boundary explicit', () => {
    const prompt = assembleAgentSystem({ workspace: 'WORKSPACE_RULES' });

    expect(prompt).toContain('骨架模板只规定对应卡片的结构、字段和填写规范');
    expect(prompt).toContain('不决定 Agent 的任务流程、检索策略或阶段职责');
  });

  it('joins generic prompt parts while skipping empty content', () => {
    expect(
      assemblePromptParts([
        { content: '  base prompt  ' },
        { label: 'empty', content: '   ' },
        { content: 'related context' },
      ]),
    ).toBe('base prompt\n\nrelated context');
  });
});
