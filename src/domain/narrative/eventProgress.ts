import type { EventDetails } from '../../db/types';

export type EventProgressAction =
  | { type: 'start' | 'complete'; chapterId: string }
  | { type: 'undo_start' | 'undo_complete' };

/** Chapter membership and order are checked by the repository before persistence. */
export function transitionEventProgress(
  current: EventDetails,
  action: EventProgressAction,
): EventDetails {
  switch (action.type) {
    case 'start':
      if (current.started_chapter_id === action.chapterId) return current;
      if (current.story_status !== 'not_started') throw new Error('请先撤销事件开始确认。');
      return { ...current, story_status: 'in_progress', started_chapter_id: action.chapterId };
    case 'complete':
      if (current.story_status === 'completed' && current.completed_chapter_id === action.chapterId) return current;
      if (current.story_status !== 'in_progress') throw new Error('请先确认事件开始，或撤销原完成确认。');
      return { ...current, story_status: 'completed', completed_chapter_id: action.chapterId };
    case 'undo_complete':
      return current.story_status === 'completed'
        ? { ...current, story_status: 'in_progress', completed_chapter_id: null }
        : current;
    case 'undo_start':
      return { ...current, story_status: 'not_started', started_chapter_id: null, completed_chapter_id: null };
  }
}
