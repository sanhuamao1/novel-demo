import { parseTurnContext } from '../turn/turnContext';
import type { ReadScope } from './readScope';

/** 写作独立构建上下文。旧消息没有范围标记时不恢复到模型请求。 */
export function scopedHistory<T extends { id: string; context_json: string | null }>(
  messages: T[], scope: ReadScope, key: string, currentUserId: string,
): T[] {
  return messages.filter(message => message.id === currentUserId ||
    (scope.mode !== 'writing' && !scope.chapterId &&
      parseTurnContext(message.context_json).scopeKey === key));
}
