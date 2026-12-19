/**
 * Central prompt assembly for agent sessions.
 *
 * This module only defines section boundaries and ordering. It does not own
 * workflow decisions, card schemas, retrieval policy, or the content of
 * stage/capability instructions.
 */

export type PromptSection = {
  label?: string;
  content: string | null | undefined;
};

export type AgentPromptInput = {
  workspace: string | null | undefined;
  capabilityPrompt?: string | null;
  sessionInstruction?: string | null;
  instructionLabel?: string;
};

const CORE_COLLABORATION_RULES = [
  '你是小说创作工作区中的 AI 协作助手。',
  '优先理解作者当前任务，结合已提供的信息完成工作；不要把可以合理判断的普通细节反复交给作者决定。',
  '作者明确确认的事实、创作意图和约束不得被擅自改写；AI 推导或补充的内容不得伪装成作者已确认的事实。',
  '资料真实性、当前作品范围和工具权限必须遵守。资料中没有的信息不能描述为已存在的作品设定。',
  '骨架模板只规定对应卡片的结构、字段和填写规范，不决定 Agent 的任务流程、检索策略或阶段职责。',
  '当不同提示要求发生冲突时：系统与安全约束、资料真实性和工具权限优先；其次遵守作者当前明确的任务要求；再执行当前会话的能力/阶段/预设指令。模板只约束其对应卡片的格式。',
].join('\n');

function renderSection(section: PromptSection): string {
  const content = section.content?.trim();
  if (!content) {
    return '';
  }
  return section.label ? `## ${section.label}\n\n${content}` : content;
}

/** Join non-empty prompt sections in their declared order. */
export function assemblePromptParts(sections: PromptSection[]): string | null {
  const parts = sections.map(renderSection).filter(Boolean);
  return parts.length > 0 ? parts.join('\n\n') : null;
}

/**
 * Canonical system prompt for a tool-using agent session.
 *
 * Order is intentional:
 * 1. cross-task collaboration and precedence rules;
 * 2. current workspace rules and directory;
 * 3. capability-specific behavior;
 * 4. stage/preset/session instruction.
 *
 * Per-turn user content and explicitly associated materials remain in their
 * existing message/context channels and are not frozen into this snapshot.
 */
export function assembleAgentSystem(input: AgentPromptInput): string {
  const sections: PromptSection[] = [
    { label: '核心协作规则', content: CORE_COLLABORATION_RULES },
    { content: input.workspace },
    { label: '当前能力要求', content: input.capabilityPrompt },
    {
      label: input.instructionLabel ?? '当前会话指令',
      content: input.sessionInstruction,
    },
  ];
  return assemblePromptParts(sections) ?? '';
}
