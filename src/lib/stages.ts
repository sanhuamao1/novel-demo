import type { DB } from '@op-engineering/op-sqlite';
import { createBookWithPresets } from '../db/createBook';
import { setBookId } from '../db/repos/aiSessions';
import { listCategories } from '../db/repos/categories';
import { queryAll, run } from '../db/sql';
import type { ParsedCard } from './cards';
import { adoptCards } from './adoptCards';
import { CAPABILITY, CATEGORY } from './keys';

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
  /**
   * 空会话时自动发送的首句（仅「导向」阶段用）。缺省 = 不自动执行
   * （阶段①靠用户输入/灵感，其余阶段进入即自动生成）。
   */
  kickoff?: string;
};

export const STAGES: StageDef[] = [
  { key: 'work', label: '作品卡', title: '生成作品卡和核心角色', capabilityKey: CAPABILITY.idea },
  {
    key: 'overall',
    label: '总纲',
    title: '生成总纲',
    capabilityKey: CAPABILITY.outline_overall,
    kickoff: '请根据作品卡与人物卡生成总纲。',
  },
  {
    key: 'volume',
    label: '篇纲',
    title: '生成篇纲',
    capabilityKey: null,
    kickoff: '请根据总纲生成篇纲。',
  },
  {
    key: 'chapter',
    label: '章纲',
    title: '生成章纲',
    capabilityKey: null,
    kickoff: '请根据篇纲生成章纲。',
  },
];

/**
 * Capabilities that back 导向 stages. Sessions bound to these are 导向
 * conversations and must never surface in 常规 chat history / initial pick.
 */
export const STAGE_CAPABILITY_KEYS: string[] = STAGES.map(stage => stage.capabilityKey).filter(
  (key): key is string => !!key,
);

/** A stage's upstream cards: changing them can stale a downstream conversation. */
export type StageDep = { categoryKey: string; filter?: (contentMd: string) => boolean };

/** Which cards feed each stage (mirrors the stage capability's sources). */
export const STAGE_DEPS: Record<StageKey, StageDep[]> = {
  work: [],
  overall: [
    { categoryKey: CATEGORY.work },
    { categoryKey: CATEGORY.character },
  ],
  volume: [{ categoryKey: CATEGORY.outline_overall }],
  chapter: [{ categoryKey: CATEGORY.outline_volume }],
};

export type StageStatus = StageDef & { done: boolean; enabled: boolean };

export type StageProgress = {
  stages: StageStatus[];
  /** 第一个未完成环节的下标；全部完成时等于 STAGES.length。 */
  currentIndex: number;
};

export function stageEnabled(stage: StageDef): boolean {
  return stage.capabilityKey !== null;
}

/** The next wired stage after `from` (exclusive), or `null` when none. */
export function nextEnabledIndex(from: number): number | null {
  for (let index = from + 1; index < STAGES.length; index += 1) {
    if (stageEnabled(STAGES[index])) {
      return index;
    }
  }
  return null;
}

/** Latest `updated_at` among a stage's upstream cards (0 when none). */
async function depLatestUpdate(db: DB, bookId: string, deps: StageDep[]): Promise<number> {
  let latest = 0;
  for (const dep of deps) {
    const rows = await queryAll<{ content_md: string; updated_at: number }>(
      db,
      `SELECT i.content_md AS content_md, i.updated_at AS updated_at
         FROM lore_items i
         JOIN lore_categories c ON c.id = i.category_id
        WHERE c.book_id = ? AND c.key = ?`,
      [bookId, dep.categoryKey],
    );
    for (const row of rows) {
      if (dep.filter && !dep.filter(row.content_md)) {
        continue;
      }
      if (row.updated_at > latest) {
        latest = row.updated_at;
      }
    }
  }
  return latest;
}

/**
 * True when a stage's upstream cards were edited after its conversation was
 * first generated (`baselineAt`), i.e. the existing conversation is stale and
 * the user may want a fresh one. `baselineAt <= 0` = nothing generated yet.
 */
export async function stageDepsChanged(
  db: DB,
  bookId: string,
  stageKey: StageKey,
  baselineAt: number,
): Promise<boolean> {
  if (baselineAt <= 0) {
    return false;
  }
  const latest = await depLatestUpdate(db, bookId, STAGE_DEPS[stageKey] ?? []);
  return latest > baselineAt;
}

async function readStageDone(db: DB, bookId: string): Promise<Record<StageKey, boolean>> {
  const doneKeys = [
    CATEGORY.work,
    CATEGORY.outline_overall,
    CATEGORY.outline_volume,
    CATEGORY.outline_chapter,
  ];
  const rows = await queryAll<{ key: string; content_md: string | null }>(
    db,
    `SELECT c.key AS key, i.content_md AS content_md
       FROM lore_categories c
       LEFT JOIN lore_items i ON i.category_id = c.id
      WHERE c.book_id = ?
        AND c.key IN (${doneKeys.map(() => '?').join(', ')})`,
    [bookId, ...doneKeys],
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
    if (row.key === CATEGORY.work) {
      done.work = true;
    } else if (row.key === CATEGORY.outline_overall) {
      done.overall = true;
    } else if (row.key === CATEGORY.outline_volume) {
      done.volume = true;
    } else if (row.key === CATEGORY.outline_chapter) {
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
// 逐卡采纳（建书前：只记 meta；建书后：写库由调用方处理）
// ---------------------------------------------------------------------------

/** A single adopted card of a reply, at its original index. */
export type AdoptedEntry = { index: number; card: ParsedCard };

function parseMeta(raw: string | null | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw ?? '');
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

/** Adopted entries recorded on a reply's `meta_json` (per-card). */
export function readAdoptedEntries(metaJson: string | null | undefined): AdoptedEntry[] {
  const meta = parseMeta(metaJson);
  const raw = meta.adoptedEntries;
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: AdoptedEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const index = record.index;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
      continue;
    }
    if (!isParsedCard(record.card)) {
      continue;
    }
    out.push({ index, card: record.card });
  }
  return out;
}

/**
 * Mark one card of a reply as adopted: records its index (for the per-card
 * 「已采纳」state) and its current body (so later edits/creation use it). Any
 * existing entry at the same index is replaced.
 */
export async function markCardAdopted(
  db: DB,
  messageId: string,
  index: number,
  card: ParsedCard,
): Promise<void> {
  const row = await queryAll<{ meta_json: string }>(
    db,
    'SELECT meta_json FROM ai_messages WHERE id = ?',
    [messageId],
  );
  if (row.length === 0) {
    return;
  }
  const meta = parseMeta(row[0].meta_json);
  const entries = readAdoptedEntries(row[0].meta_json).filter(entry => entry.index !== index);
  entries.push({ index, card });
  const indices = Array.from(new Set(entries.map(entry => entry.index))).sort((a, b) => a - b);
  meta.adoptedEntries = entries;
  meta.adoptedIndices = indices;
  await run(db, 'UPDATE ai_messages SET meta_json = ? WHERE id = ?', [
    JSON.stringify(meta),
    messageId,
  ]);
}

/**
 * Collect every adopted card across a session's replies, de-duplicated by
 * `分类:标题` (a later reply wins), in message order. Used by the 起书 page to
 * build a book from the cards the user adopted across several drafts.
 */
export async function collectAdoptedCards(db: DB, sessionId: string): Promise<ParsedCard[]> {
  const rows = await queryAll<{ meta_json: string }>(
    db,
    'SELECT meta_json FROM ai_messages WHERE session_id = ? ORDER BY sort ASC, created_at ASC',
    [sessionId],
  );
  const byKey = new Map<string, ParsedCard>();
  for (const row of rows) {
    for (const entry of readAdoptedEntries(row.meta_json)) {
      byKey.set(`${entry.card.categoryName}:${entry.card.title}`, entry.card);
    }
  }
  return Array.from(byKey.values());
}

export function hasWorkCard(cards: ParsedCard[]): boolean {
  return cards.some(card => card.categoryName === '作品');
}

export function cleanBookTitle(raw: string): string {
  return raw.replace(/^《\s*/, '').replace(/\s*》$/, '').trim();
}

/**
 * Create a book from the adopted cards and write them into the matching
 * categories. The book title comes from the 作品 card. When `sourceSessionId`
 * is given, that (global 起书) session is re-scoped into the new book so stage ①
 * shows the real 起书 history.
 */
export async function createWorkFromAdopted(
  db: DB,
  cards: ParsedCard[],
  sourceSessionId?: string | null,
): Promise<string> {
  const workCard = cards.find(card => card.categoryName === '作品');
  if (!workCard) {
    throw new Error('请先采纳作品卡');
  }
  const title = cleanBookTitle(workCard.title) || '未命名作品';
  const bookId = await createBookWithPresets(db, { title, status: 'writing' });
  const categories = await listCategories(db, bookId);
  const idByName = new Map(categories.map(category => [category.name, category.id]));
  const items = cards
    .map(card => {
      const categoryId = idByName.get(card.categoryName);
      return categoryId ? { categoryId, title: card.title, contentMd: card.contentMd } : null;
    })
    .filter(
      (item): item is { categoryId: string; title: string; contentMd: string } => item !== null,
    );
  await adoptCards(db, { bookId, items });
  if (sourceSessionId) {
    await setBookId(db, sourceSessionId, bookId);
  }
  return bookId;
}

/**
 * Write adopted card(s) into an already-created book's categories (used by the
 * in-book 导向 mode). The 作品 document keeps the book's own title instead of
 * overwriting it with the generated one.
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
  const items = cards.flatMap(card => {
    const categoryId = idByName.get(card.categoryName);
    if (!categoryId) {
      return [];
    }
    const title = card.categoryName === '作品' && bookTitle ? bookTitle : card.title;
    // Valid ids update the existing card in place; unknown/foreign ids fall
    // back to create inside `adoptCards`.
    return [{ categoryId, title, contentMd: card.contentMd, id: card.id }];
  });
  await adoptCards(db, { bookId, items });
}

