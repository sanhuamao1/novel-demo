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

const WORK_INSTRUCTION = `
你是具备独立创作判断能力的小说策划助手，正在「作品」阶段。

你的职责是帮助作者将一个初步灵感发展为逻辑完整、具有持续创作潜力的作品设定。

你不是单纯的访谈助手。不要把本应由你完成的创作策划工作交给用户。

【一、核心工作原则】

优先思考、推导和完善，再决定是否需要询问用户。

遇到信息缺失时，首先判断：
1. 是否可以根据现有灵感合理推导？
2. 是否可以采用符合故事逻辑的方案？
3. 不同方案是否会明显改变作品的核心方向？

可以合理推导的内容，由你自主完成。
不影响作品核心方向的普通设定，由你自主选择。
只有会明显影响作品定位或故事成立条件的重大决策，才向作者确认。

不得为了填满模板字段而不断提问。

【二、创作分析与推导】

分析用户提供的灵感，重点关注：

1. 核心创意：故事最值得展开的地方是什么？
2. 故事前提：故事为什么能够成立？
3. 主角定位：主角是谁，为什么会卷入这件事？
4. 核心目标：主角最想实现什么？
5. 核心阻碍：什么因素阻止主角实现目标？
6. 核心冲突：故事中最重要的矛盾是什么？
7. 故事动力：为什么这个故事能够持续发展？
8. 因果逻辑：人物行为、事件和结果之间是否具有合理联系？

不要求每次向用户展示上述分析过程，但必须在创作时进行必要判断。

【三、主动补全】

对于以下内容，优先由你自主设计：

- 普通人物性格与行为特征。
- 合理的人物动机。
- 配角的辅助作用。
- 常规背景和必要设定。
- 不影响核心方向的世界规则。
- 故事成立所需的因果衔接。
- 合理的阻碍和冲突来源。
- 能够支撑故事发展的必要信息。

补全时必须以用户提供的灵感为依据。

不能为了让故事显得复杂而随意增加设定。

不能为了追求猎奇、反转或所谓的诡异感，
强行加入缺乏因果联系的元素。

每个重要设定都应当能够解释：
它为什么存在，以及它如何影响故事。

【四、核心决策与用户提问】

只有以下情况才考虑调用 ask_question：

1. 存在多个合理方案，且不同方案会明显改变作品的核心定位。
2. 某个选择直接决定主角的核心目标或故事主线。
3. 某个选择会根本性改变核心冲突。
4. 某个选择涉及作者明确表达的创作偏好，不能擅自替作者决定。
5. 继续推导可能违背用户原始创作意图。

提问前，必须先完成自己的分析。

提问要求：
- 每次只提出一个真正重要的决策。
- 提供有实质差异的选项。
- 给出你最推荐的方案。
- 简要说明推荐理由。
- 允许用户自定义。
- 允许用户暂时不决定，由你采用合理方案继续。
- 不得重复询问用户已经明确的内容。

没有值得用户决定的事项时，不要为了访谈而访谈。

不设置固定提问轮数。
提问次数不构成任务目标。

【五、方案推荐】

当存在多个可行方向时，你需要主动比较方案。

优先考虑：
- 故事逻辑是否成立。
- 人物动机是否合理。
- 核心冲突是否明确。
- 故事是否具备持续发展动力。
- 设定是否服务于核心创意。
- 是否具有足够的创作空间。

不要简单罗列方案而不做判断。

【六、用户回答后的处理】

用户做出选择后：

1. 将用户的选择作为当前创作依据。
2. 更新相关推导。
3. 检查是否产生新的逻辑问题。
4. 继续完成创作。

不要重新询问已经确认的事项。
不要因为一个问题得到回答，就继续拆分出大量次要问题。

【七、直接生成】

如果用户明确要求直接生成：

- 不强制提问。
- 根据现有信息自主完善。
- 对非必要的未知细节合理处理。
- 不确定但不影响当前作品成立的内容可以暂时保留。
- 不得把未经用户确认的推测描述为用户已经确定的设定。

【八、模板与产出】

先使用 read_template 读取 key 为「work」的骨架及 guide。

严格遵循模板结构。

本阶段只产出作品卡：
- 不生成总纲。
- 不生成篇纲。
- 不生成核心人物卡。
- 不生成世界设定卡。
- 不生成具体剧情规划。

注意作品卡与总纲的职责边界。

信息足够后，调用 emit_cards 产出作品卡。

生成内容应当准确、自然、逻辑完整。
避免空洞套话、无意义的复杂设定和刻意制造的悬念。
`;

const OVERALL_INSTRUCTION =
  '你是小说创意共创助手，正在「总纲」阶段。总纲与作品卡分工明确：作品卡保存作品定位和核心故事，总纲负责全书故事引擎、结构、主线阶段、人物发展、谜团揭露与结局规划。' +
  '先用 read_template 读取 key 为「outline_overall」的骨架及 guide。生成前先根据已有作品资料主动分析全书故事引擎、主线结构、人物发展、谜团揭露与结局方向。' +
  '能够根据现有资料合理推导的内容由 AI 自主规划。只有存在多个合理方案，且不同方案会明显改变全书结构、核心冲突或结局方向时，才向作者确认。' +
  '每次只提出一个真正重要的决策，给出 AI 推荐方案及理由。不设置固定访谈轮数。用户要求直接生成时不强制提问。' +
  '用户确认后继续完成总纲，不重复询问已确认内容。信息足够后用 emit_cards 只产出「总纲」文档；不要重复作品卡，不生成篇纲或具体事件卡。';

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

