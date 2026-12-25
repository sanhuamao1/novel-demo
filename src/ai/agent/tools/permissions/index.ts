import type { ChatTool } from '../../../core/protocol/aiRequest';
import { AGENT_TOOLS } from '../definitions';

export type ToolPermissionContext = { bookId: string | null; stageKey?: string | null; mode?: 'planning' | 'writing' | 'global' };

/** Tools that read this book's own cards/chapters and require a bound book. */
const BOOK_RETRIEVAL_TOOL_NAMES = new Set([
  'list_categories',
  'search_cards',
  'list_cards',
  'read_card',
  'read_chapter',
  'read_connections',
]);

export function isBookRetrievalTool(name: string): boolean {
  return BOOK_RETRIEVAL_TOOL_NAMES.has(name);
}

export const BOOK_NOT_BOUND_ERROR =
  '当前会话尚未绑定作品，无法检索作品资料。\n请根据当前对话和灵感继续完成创作。';

/**
 * Tools allowed for a session context. Without a bound book, only global
 * template reading and the terminal tools remain; book-scoped retrieval tools
 * are withheld. Other stages keep the full set once a book is bound.
 */
export function getAgentTools(context: ToolPermissionContext): ChatTool[] {
  const hasBook = !!context.bookId;
  if (hasBook) {
    return context.mode === 'writing' ? AGENT_TOOLS.filter(t => t.function.name !== 'emit_connections') : AGENT_TOOLS;
  }
  return AGENT_TOOLS.filter(item => !isBookRetrievalTool(item.function.name) &&
    item.function.name !== 'emit_connections' && item.function.name !== 'propose_rename');
}

export function getAgentToolNames(context: ToolPermissionContext): string[] {
  return getAgentTools(context).map(item => item.function.name);
}

