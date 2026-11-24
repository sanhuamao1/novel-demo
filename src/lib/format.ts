import type { BookStatus, ChapterStatus } from '../db/types';
import { colors } from '../theme/tokens';

export const BOOK_STATUS_LABEL: Record<BookStatus, string> = {
  writing: '连载中',
  done: '已完结',
  archived: '暂搁',
};

export const CHAPTER_STATUS_LABEL: Record<ChapterStatus, string> = {
  draft: '草稿',
  done: '完成',
  revise: '待改',
};

export const CHAPTER_STATUS_COLOR: Record<ChapterStatus, string> = {
  draft: colors.textMuted,
  done: colors.success,
  revise: colors.warning,
};

export const BOOK_STATUS_OPTIONS: BookStatus[] = ['writing', 'done', 'archived'];
export const CHAPTER_STATUS_OPTIONS: ChapterStatus[] = ['draft', 'done', 'revise'];

/** Compact word count: 999 / 3,204 / 12.4万. */
export function formatWordCount(n: number): string {
  if (n >= 10000) {
    const wan = n / 10000;
    return `${wan >= 100 ? Math.round(wan) : wan.toFixed(1)}万`;
  }
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
