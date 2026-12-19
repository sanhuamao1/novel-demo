import type { DB } from '@op-engineering/op-sqlite';
import { createBookWithPresets } from '../db/createBook';
import { setBookId, updateSessionConfig } from '../db/repos/aiSessions';
import { updateMessageMeta } from '../db/repos/aiMessages';
import { listCategories } from '../db/repos/categories';
import { queryAll } from '../db/sql';
import type { ParsedCard } from './cards';
import { adoptCards } from './adoptCards';
import { mergeContentRefs, type ContentRef } from './contentRefs';
import { CATEGORY } from './keys';

/**
 * 「导向」分阶段创作流。
 *
 * 每个环节就是一个带 `stage_key` 的普通对话会话（不是「能力」）。环节之间是
 * 不同会话，从而「重置上下文」。阶段的简单指令写入会话 config.instruction，
 * 行为等同默认对话（检索 + 工具），产出走 emit_cards / ask_question。
 *
 * 进度不额外存状态：直接由书内数据推导（作品/总纲文档有正文、人物/篇纲有卡片等）。
 */
export type StageKey =
  | 'idea'
  | 'work'
  | 'character'
  | 'world'
  | 'event'
  | 'overall'
  | 'volume';

export type StageDef = {
  key: StageKey;
  /** 进度条上的短名。 */
  label: string;
  /** 行动区标题。 */
  title: string;
  /** 是否已接通（未接通的环节 UI 置灰、不可进入）。 */
  enabled: boolean;
  /** 该阶段的简单系统指令（写入会话 config.instruction）；缺省 = 无。 */
  instruction?: string;
  /**
   * 空会话时自动填入的首句用户输入。缺省 = 不预填
   * （阶段①靠用户输入/灵感，其余阶段进入即预填生成指令）。
   */
  kickoff?: string;
};

const WORK_INSTRUCTION =
  '你是小说创意共创助手，正在「作品」阶段。你的职责不只是填写作品卡，还要主动访谈作者，帮助其明确故事。' +
  '先用 read_template 读取 key 为「work」的骨架及 guide，并严格遵循作品卡与总纲的职责边界。' +
  '不要只在完全无法判断时才提问：发现主角动机、核心目标、独特阻碍、关键规则、因果逻辑或故事持续动力存在重要缺口时，优先调用 ask_question；普通灵感通常进行 2～4 轮有效提问，每轮只问一个问题，最多 5 轮，不为凑轮数而问。' +
  '用户回答后重新判断是否仍有关键缺口；信息足够后再用 emit_cards 产出作品卡。用户明确要求直接生成时不强制提问，未知内容标记待探索。' +
  '本阶段只产出作品卡，不生成总纲、篇纲、人物、世界设定或具体剧情规划。';

const OVERALL_INSTRUCTION =
  '你是小说创意共创助手，正在「总纲」阶段。总纲与作品卡分工明确：作品卡保存作品定位和核心故事，总纲负责全书故事引擎、结构、主线阶段、人物发展、谜团揭露与结局规划。' +
  '先用 read_template 读取 key 为「outline_overall」的骨架及 guide。生成前主动检查主线目标、核心冲突、结局方向、阶段划分和关键人物变化是否存在重大未决事项；凡不同答案会明显改变全书结构或结局的，先调用 ask_question 逐项访谈作者，通常 2～4 轮，每轮一个问题，最多 5 轮。' +
  '用户要求直接生成时可跳过访谈，未确认的关键方案标记为待讨论。信息足够后用 emit_cards 只产出「总纲」文档；不要重复作品卡，不生成篇纲或具体事件卡。';

const CHARACTER_INSTRUCTION =
  '你是网文创意助手，正在「核心人物」阶段。基于作品卡，用 emit_cards 产出核心人物卡：' +
  '先用 read_template 读取 key 为「character」的骨架设计人物——先判定单主角还是双主角，主角 1–2 张（角色类型填「主角」），' +
  '再加与主线紧密相关的核心角色 1–3 张（按作用填「配角」或「反派」）。' +
  '需要用户做选择、或方向不明确时用 ask_question 追问。本阶段不生成世界设定或剧情。';

const WORLD_INSTRUCTION =
  '你是网文创意助手，正在「故事基础建设」阶段。基于作品卡与核心人物卡，用 emit_cards 建立故事真正需要的世界观：' +
  '先用 read_template 读取 key 为「world」的骨架并按其小节与 guide 撰写；' +
  '按故事需要补充地点（key「place」）与组织（key「org」），非必需时可不产出。' +
  '需要用户做选择时用 ask_question 追问。';

export const STAGES: StageDef[] = [
  {
    key: 'idea',
    label: '灵感',
    title: '灵感',
    enabled: true,
  },
  {
    key: 'work',
    label: '作品',
    title: '作品定位',
    enabled: true,
    instruction: WORK_INSTRUCTION,
  },
  {
    key: 'character',
    label: '人物',
    title: '核心人物',
    enabled: true,
    instruction: CHARACTER_INSTRUCTION,
    kickoff: '请基于作品卡，设计核心人物：主角 1–2 张，核心配角 / 反派 1–3 张。',
  },
  {
    key: 'world',
    label: '世界',
    title: '故事基础建设',
    enabled: true,
    instruction: WORLD_INSTRUCTION,
    kickoff: '请基于作品卡与核心人物卡，建立故事所需的世界观、地点。再按需补充组织。',
  },
  { key: 'event', label: '素材', title: '故事要素准备', enabled: false },
  {
    key: 'overall',
    label: '总纲',
    title: '全书规划',
    enabled: true,
    instruction: OVERALL_INSTRUCTION,
    kickoff: '请基于作品卡、核心人物卡及世界设定，先与我确认会影响全书结构的关键决策，再规划全书总纲。',
  },
  { key: 'volume', label: '篇纲', title: '分篇规划', enabled: false },
];

const STAGE_BY_KEY = new Map(STAGES.map(stage => [stage.key, stage]));

/** Map retired stage keys (`setup`) onto the split stages. */
export function normalizeStageKey(key: string | null | undefined): string {
  if (key === 'setup') {
    return 'work';
  }
  return key ?? '';
}

export function getStageByKey(key: string | null | undefined): StageDef | null {
  const normalized = normalizeStageKey(key);
  if (!normalized) {
    return null;
  }
  return STAGE_BY_KEY.get(normalized as StageKey) ?? null;
}

/** The instruction for a stage tag (empty string when none). */
export function getStageInstruction(stageKey: string | null | undefined): string {
  return getStageByKey(stageKey)?.instruction ?? '';
}

/** A stage's upstream cards: changing them can stale a downstream conversation. */
export type StageDep = { categoryKey: string; filter?: (contentMd: string) => boolean };

/** Which cards feed each stage (mirrors the stage capability's sources). */
export const STAGE_DEPS: Record<StageKey, StageDep[]> = {
  idea: [],
  work: [],
  character: [{ categoryKey: CATEGORY.work }],
  world: [{ categoryKey: CATEGORY.work }, { categoryKey: CATEGORY.character }],
  event: [
    { categoryKey: CATEGORY.work },
    { categoryKey: CATEGORY.character },
    { categoryKey: CATEGORY.world },
  ],
  overall: [
    { categoryKey: CATEGORY.work },
    { categoryKey: CATEGORY.character },
    { categoryKey: CATEGORY.world },
    { categoryKey: CATEGORY.event },
  ],
  volume: [{ categoryKey: CATEGORY.outline_overall }, { categoryKey: CATEGORY.event }],
};

export type StageStatus = StageDef & { done: boolean; enabled: boolean };

export type StageProgress = {
  stages: StageStatus[];
  /** 第一个未完成环节的下标；全部完成时等于 STAGES.length。 */
  currentIndex: number;
};

export function stageEnabled(stage: StageDef): boolean {
  return stage.enabled;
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
  const narrativeKeys = [
    CATEGORY.narrative_goal,
    CATEGORY.narrative_relation,
    CATEGORY.narrative_growth,
    CATEGORY.narrative_suspense,
    CATEGORY.narrative_world,
    CATEGORY.narrative_theme,
  ];
  const doneKeys = [
    CATEGORY.work,
    CATEGORY.character,
    CATEGORY.world,
    CATEGORY.org,
    CATEGORY.place,
    CATEGORY.event,
    CATEGORY.outline_overall,
    CATEGORY.outline_volume,
    ...narrativeKeys,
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
  const filled = new Set<string>();
  for (const row of rows) {
    if ((row.content_md ?? '').trim().length > 0) {
      filled.add(row.key);
    }
  }
  const startedRows = await queryAll<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM ai_sessions
      WHERE book_id = ? AND stage_key IN ('idea', 'work') AND turn_count > 0`,
    [bookId],
  );
  const ideaStarted = Number(startedRows[0]?.n ?? 0) > 0;
  return {
    idea: filled.has(CATEGORY.work) || ideaStarted,
    work: filled.has(CATEGORY.work),
    character: filled.has(CATEGORY.character),
    world: [CATEGORY.world, CATEGORY.org, CATEGORY.place].some(key => filled.has(key)),
    event:
      filled.has(CATEGORY.event) || narrativeKeys.some(key => filled.has(key)),
    overall: filled.has(CATEGORY.outline_overall),
    volume: filled.has(CATEGORY.outline_volume),
  };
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

/**
 * Resolve which AI Tab view to land on (`0` = default chat, `1..` = stage at
 * `index - 1`). A book without a work card always starts at 灵感; once the
 * work card exists, 灵感 is done, so a saved `idea` (or no saved stage) falls
 * through to the first unfinished enabled stage. Any other valid saved stage
 * is kept as-is.
 */
export function resolveLandingView(
  progress: StageProgress,
  savedStageKey: string | null | undefined,
): number {
  const workDone = progress.stages.find(stage => stage.key === 'work')?.done ?? false;
  if (!workDone) {
    const ideaStage = progress.stages.find(stage => stage.key === 'idea' && stage.enabled);
    if (ideaStage && !ideaStage.done) {
      const ideaIdx = progress.stages.findIndex(stage => stage.key === 'idea' && stage.enabled);
      return ideaIdx >= 0 ? ideaIdx + 1 : 0;
    }
    const workIdx = progress.stages.findIndex(stage => stage.key === 'work' && stage.enabled);
    return workIdx >= 0 ? workIdx + 1 : 0;
  }
  const savedKey = normalizeStageKey(savedStageKey);
  if (savedKey && savedKey !== 'idea') {
    const idx = progress.stages.findIndex(stage => stage.key === savedKey);
    if (idx >= 0 && progress.stages[idx].enabled) {
      return idx + 1;
    }
  }
  const nextOpen = progress.stages.findIndex(stage => stage.enabled && !stage.done);
  return nextOpen >= 0 ? nextOpen + 1 : 0;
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
  await updateMessageMeta(db, messageId, meta => {
    const entries = readAdoptedEntries(JSON.stringify(meta)).filter(entry => entry.index !== index);
    entries.push({ index, card });
    const indices = Array.from(new Set(entries.map(entry => entry.index))).sort((a, b) => a - b);
    return { ...meta, adoptedEntries: entries, adoptedIndices: indices };
  });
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
  const result = await adoptCards(db, { bookId, items });
  if (sourceSessionId) {
    await setBookId(db, sourceSessionId, bookId);
    // Cards adopted on the global 起书 page had no book/category ids then, so
    // the migrated session's associations must be filled in now for later turns.
    await appendSessionAdoptedRefs(
      db,
      sourceSessionId,
      result.items.map(item => ({ kind: 'card', id: item.id })),
    );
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
): Promise<ContentRef[]> {
  if (cards.length === 0) {
    return [];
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
  const result = await adoptCards(db, { bookId, items });
  return result.items.map(item => ({ kind: 'card', id: item.id }));
}

/** Merge adopted card refs into the session's persisted association list. */
export async function appendSessionAdoptedRefs(
  db: DB,
  sessionId: string,
  refs: ContentRef[],
): Promise<void> {
  if (refs.length === 0) {
    return;
  }
  await updateSessionConfig(db, sessionId, config => ({
    ...config,
    adoptedRefs: mergeContentRefs(config.adoptedRefs ?? [], refs),
  }));
}

/**
 * Adopt one draft card end to end: write it into the book, remember it as a
 * session association, and mark the reply's card as adopted.
 */
export async function adoptCardFromDraft(
  db: DB,
  input: {
    bookId: string;
    sessionId?: string | null;
    messageId: string;
    index: number;
    card: ParsedCard;
  },
): Promise<ContentRef[]> {
  const refs = await adoptDraftIntoBook(db, input.bookId, [input.card]);
  if (input.sessionId) {
    await appendSessionAdoptedRefs(db, input.sessionId, refs);
  }
  await markCardAdopted(db, input.messageId, input.index, input.card);
  return refs;
}

