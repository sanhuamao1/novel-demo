import type { DB } from '@op-engineering/op-sqlite';
import { queryOne } from '../../../db/sql';
import { assembleAgentSystem } from '../../prompts/assembler';
import { buildWorkspaceSystem } from '../workspace/workspaceContext';
import { loadReadView, renderReadContext } from './readView';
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
  const system = assembleAgentSystem({
    workspace: [scopeDescription(scope), workspace, renderReadContext(view)].filter(Boolean).join('\n\n'),
    capabilityPrompt: input.capabilityPrompt,
    sessionInstruction: input.sessionInstruction,
    instructionLabel: input.instructionLabel,
  });
  return { system, view };
}
