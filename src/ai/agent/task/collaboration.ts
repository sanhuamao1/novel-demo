import { normalizeQuestion, type ReplyQuestion } from '../../../lib/question';
import type { TaskState } from './taskState';

export const COLLABORATION_RULES = [
  '普通细节由 AI 合理补全。多个低影响方案可给出推荐和理由并继续。',
  '涉及作品核心方向且现有信息不足时，使用 ask_question。一次询问一个关键问题，提供有区别的选项及推荐理由。',
  '已有用户决定时避免重复提问。用户跳过时可采用临时建议，明确其未确认状态。用户改变方向时重新评估依赖该方向的决策，保留无关内容。',
  '用户未采纳的草稿不得写入作品。需要确认的问题和建议通过任务状态记录。',
].join('\n');

export function recordQuestion(state: TaskState | null, question: ReplyQuestion, goal: string): TaskState {
  const current: TaskState = state ?? { version: 1, goal, status: 'active', decisions: [], questions: [] };
  const id = question.topic;
  return {
    ...current,
    status: 'waiting_user',
    questions: [...current.questions.filter(q => q.id !== id), { id, question: question.question, status: 'open' }],
  };
}

/** Reopening a resolved topic requires an explicit state update first. */
export function resolvedQuestionTopic(state: TaskState | null, topic: string): boolean {
  if (!state || !topic.trim()) return false;
  return state.questions.some(q => q.id === topic && (q.status === 'answered' || q.status === 'skipped'));
}

/** Match the existing question UI's formatted answer to its preceding question. */
export function applyQuestionAnswer(state: TaskState | null, rawQuestion: unknown, text: string): TaskState | null {
  if (!state || !rawQuestion || typeof rawQuestion !== 'object') return state;
  const question = normalizeQuestion(rawQuestion as Record<string, unknown>);
  const skipped = text === '这个先不定，由你替我决定';
  const prefix = question.topic + '：';
  if (!skipped && !text.startsWith(prefix)) return state;
  if (!state.questions.some(q => q.id === question.topic && q.status === 'open')) return state;
  const value = skipped ? '' : text.slice(prefix.length).trim();
  if (!skipped && !value) return state;
  return {
    ...state,
    status: 'active',
    questions: state.questions.map(q => q.id === question.topic && q.status === 'open'
      ? { ...q, status: skipped ? 'skipped' : 'answered' } : q),
    decisions: skipped ? state.decisions : [
      ...state.decisions.filter(d => d.key !== question.topic),
      { key: question.topic, value, source: 'user', evidence: text },
    ],
  };
}
