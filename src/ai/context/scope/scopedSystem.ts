import type { DB } from '@op-engineering/op-sqlite';
import { queryOne } from '../../../db/sql';
import { assembleAgentSystem } from '../../prompts/assembler';
import { buildWorkspaceSystem } from '../workspace/workspaceContext';
import { loadReadView, renderReadContext } from './readView';
import { readConnections } from './readConnections';
import { scopeDescription, type ReadScope } from './readScope';

/** 对话实际使用的系统消息构建入口。每轮重新读取范围内的资料。 */
export async function buildScopedSystem(db: DB, scope: ReadScope, input: {
  toolsEnabled: boolean;
  allowedTools: string[];
  capabilityPrompt?: string | null;
  sessionInstruction?: string | null;
  instructionLabel?: string;
}) {
  const view = await loadReadView(db, scope);
  const book = scope.bookId
    ? await queryOne<{ title: string }>(db, 'SELECT title FROM books WHERE id = ?', [scope.bookId])
    : null;
  const workspace = await buildWorkspaceSystem(db, {
    bookId: scope.bookId, bookTitle: book?.title ?? null,
    stageKey: scope.mode === 'planning' ? scope.stageKey ?? null : null,
    toolsEnabled: input.toolsEnabled, allowedTools: input.allowedTools,
  }, view);
  const targetConnections = scope.mode === 'planning' && scope.targetLineId &&
    view.cards.some(c => c.id === scope.targetLineId && c.placement === 'narrative')
    ? '## 目标线关联计划\n' + JSON.stringify(await readConnections(db, scope, scope.targetLineId)) : '';
  const planningRules = input.toolsEnabled && scope.bookId && scope.mode !== 'writing'
    ? '## 叙事编排\n需要编排时先读取目标线、相关篇纲或总纲及可见已有事件，使用 read_connections 查看已有节点。优先复用真实事件 ID，确有缺口才生成事件草稿。emit_cards 输出草稿，emit_connections 独立提交建议；需要新草稿时可将两者同批调用，草稿用本轮唯一 draftKey。关联须作者确认，章节安排和发生状态单独维护。'
    : '';
  const system = assembleAgentSystem({
    workspace: [scopeDescription(scope), workspace, renderReadContext(view), targetConnections, planningRules].filter(Boolean).join('\n\n'),
    capabilityPrompt: input.capabilityPrompt,
    sessionInstruction: input.sessionInstruction,
    instructionLabel: input.instructionLabel,
  });
  return { system, view };
}
