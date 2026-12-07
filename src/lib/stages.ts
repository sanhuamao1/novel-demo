import type { DB } from '@op-engineering/op-sqlite';
import { createBookWithPresets } from '../db/createBook';
import { listCategories } from '../db/repos/categories';
import { queryAll, run } from '../db/sql';
import type { ParsedCard } from './cards';
import { adoptCards } from './adoptCards';

/**
 * 「导向」分阶段创作流。
 *
 * 每个环节都绑定一个能力（= 一套系统提示词），环节之间天然是不同会话，从而
 * 「重置上下文」。本轮只接通第一阶段（作品卡 + 主角），其余 `capabilityKey`
 * 为 null 表示尚未接线（UI 置灰 / 未接通）。
 *
 * 进度不额外存状态：直接由书内数据推导（作品/总纲文档有正文、篇纲/章纲有卡片）。
 */
export type StageKey = 'work' | 'overall' | 'volume' | 'chapter';

export type StageDef = {
  key: StageKey;
  /** 进度条上的短名。 */
  label: string;
  /** 行动区标题。 */
  title: string;
  /** 该环节绑定的能力；null = 尚未接通。 */
  capabilityKey: string | null;
};

export const STAGES: StageDef[] = [
  { key: 'work', label: '作品卡', title: '生成作品卡和核心角色', capabilityKey: 'idea' },
  { key: 'overall', label: '总纲', title: '生成总纲', capabilityKey: null },
  { key: 'volume', label: '篇纲', title: '生成篇纲', capabilityKey: null },
  { key: 'chapter', label: '章纲', title: '生成章纲', capabilityKey: null },
];

export type StageStatus = StageDef & { done: boolean; enabled: boolean };

export type StageProgress = {
  stages: StageStatus[];
  /** 第一个未完成环节的下标；全部完成时等于 STAGES.length。 */
  currentIndex: number;
};

export function stageEnabled(stage: StageDef): boolean {
  return stage.capabilityKey !== null;
}

async function readStageDone(db: DB, bookId: string): Promise<Record<StageKey, boolean>> {
  const rows = await queryAll<{ key: string; content_md: string | null }>(
    db,
    `SELECT c.key AS key, i.content_md AS content_md
       FROM lore_categories c
       LEFT JOIN lore_items i ON i.category_id = c.id
      WHERE c.book_id = ?
        AND c.key IN ('work', 'outline_overall', 'outline_volume', 'outline_chapter')`,
    [bookId],
  );
  const done: Record<StageKey, boolean> = {
    work: false,
    overall: false,
    volume: false,
    chapter: false,
  };
  for (const row of rows) {
    if ((row.content_md ?? '').trim().length === 0) {
      continue;
    }
    if (row.key === 'work') {
      done.work = true;
    } else if (row.key === 'outline_overall') {
      done.overall = true;
    } else if (row.key === 'outline_volume') {
      done.volume = true;
    } else if (row.key === 'outline_chapter') {
      done.chapter = true;
    }
  }
  return done;
}

/** Derive per-stage completion + the current (first unfinished) stage for a book. */
export async function deriveStageProgress(db: DB, bookId: string): Promise<StageProgress> {
  const done = await readStageDone(db, bookId);
  const stages: StageStatus[] = STAGES.map(stage => ({
    ...stage,
    done: done[stage.key],
    enabled: stageEnabled(stage),
  }));
  const firstOpen = stages.findIndex(stage => !stage.done);
  return { stages, currentIndex: firstOpen === -1 ? stages.length : firstOpen };
}

// ---------------------------------------------------------------------------
// 采纳草稿（建书前：标记消息；建书后：直接写库由调用方处理）
// ---------------------------------------------------------------------------

export type AdoptedDraft = {
  messageId: string;
  cards: ParsedCard[];
};

function parseMeta(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // ignore
  }
  return {};
}

function isParsedCard(value: unknown): value is ParsedCard {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const card = value as Record<string, unknown>;
  return (
    typeof card.categoryName === 'string' &&
    typeof card.title === 'string' &&
    typeof card.contentMd === 'string'
  );
}

/**
 * Mark one message's cards as the adopted draft. Any previously adopted message
 * in the session is cleared, so there is always a single source of truth.
 */
export async function adoptStageCards(
  db: DB,
  sessionId: string,
  messageId: string,
  cards: ParsedCard[],
): Promise<void> {
  const rows = await queryAll<{ id: string; meta_json: string }>(
    db,
    'SELECT id, meta_json FROM ai_messages WHERE session_id = ?',
    [sessionId],
  );
  for (const row of rows) {
    const meta = parseMeta(row.meta_json);
    if (row.id === messageId) {
      meta.adopted = true;
      meta.adoptedCards = cards;
    } else {
      delete meta.adopted;
      delete meta.adoptedCards;
    }
    await run(db, 'UPDATE ai_messages SET meta_json = ? WHERE id = ?', [
      JSON.stringify(meta),
      row.id,
    ]);
  }
}

/** The most recently adopted draft in a session, if any. */
export async function latestAdoptedDraft(
  db: DB,
  sessionId: string,
): Promise<AdoptedDraft | null> {
  const rows = await queryAll<{ id: string; meta_json: string }>(
    db,
    'SELECT id, meta_json FROM ai_messages WHERE session_id = ? ORDER BY sort ASC, created_at ASC',
    [sessionId],
  );
  let found: AdoptedDraft | null = null;
  for (const row of rows) {
    const meta = parseMeta(row.meta_json);
    if (meta.adopted === true && Array.isArray(meta.adoptedCards)) {
      const cards = meta.adoptedCards.filter(isParsedCard);
      if (cards.length > 0) {
        found = { messageId: row.id, cards };
      }
    }
  }
  return found;
}

export function draftHasWorkCard(draft: AdoptedDraft | null): boolean {
  return !!draft?.cards.some(card => card.categoryName === '作品');
}

export function cleanBookTitle(raw: string): string {
  return raw.replace(/^《\s*/, '').replace(/\s*》$/, '').trim();
}

/**
 * Create a book from the adopted stage-1 draft and write its cards (作品 / 主角)
 * into the matching categories. The book title comes from the 作品 card.
 */
export async function createWorkFromAdopted(
  db: DB,
  draft: AdoptedDraft,
): Promise<string> {
  const workCard = draft.cards.find(card => card.categoryName === '作品');
  if (!workCard) {
    throw new Error('请先采纳作品卡');
  }
  const title = cleanBookTitle(workCard.title) || '未命名作品';
  const bookId = await createBookWithPresets(db, { title, status: 'writing' });
  const categories = await listCategories(db, bookId);
  const idByName = new Map(categories.map(category => [category.name, category.id]));
  const items = draft.cards
    .map(card => {
      const categoryId = idByName.get(card.categoryName);
      return categoryId ? { categoryId, title: card.title, contentMd: card.contentMd } : null;
    })
    .filter(
      (item): item is { categoryId: string; title: string; contentMd: string } => item !== null,
    );
  await adoptCards(db, { bookId, items });
  return bookId;
}

/**
 * Write an already-created book's stage-1 draft straight into its categories
 * (used by the in-book 导向 mode). The 作品 document keeps the book's own title
 * instead of overwriting it with the generated one.
 */
export async function adoptDraftIntoBook(
  db: DB,
  bookId: string,
  cards: ParsedCard[],
): Promise<void> {
  if (cards.length === 0) {
    return;
  }
  const bookRow = await queryAll<{ title: string }>(
    db,
    'SELECT title FROM books WHERE id = ?',
    [bookId],
  );
  const bookTitle = bookRow[0]?.title ?? '';
  const categories = await listCategories(db, bookId);
  const idByName = new Map(categories.map(category => [category.name, category.id]));
  const items = cards
    .map(card => {
      const categoryId = idByName.get(card.categoryName);
      if (!categoryId) {
        return null;
      }
      const title =
        card.categoryName === '作品' && bookTitle ? bookTitle : card.title;
      return { categoryId, title, contentMd: card.contentMd };
    })
    .filter(
      (item): item is { categoryId: string; title: string; contentMd: string } => item !== null,
    );
  await adoptCards(db, { bookId, items });
}
