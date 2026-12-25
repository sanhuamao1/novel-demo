import type { DB } from '@op-engineering/op-sqlite';
import { createBookWithPresets } from '../../db/createBook';
import { updateMessageMeta } from '../../db/repos/aiMessages';
import { queryAll, queryOne, run, now } from '../../db/sql';
import { adoptMessageCard, writeCreationCard } from '../../db/repos/creationCards';
import { parseSessionConfig, serializeSessionConfig } from '../../ai/agent/session/sessionConfig';
import type { ParsedCard } from '../../lib/cards';
import { mergeContentRefs, type ContentRef } from '../../lib/contentRefs';
import { CATEGORY } from '../../lib/keys';
import { STAGES, normalizeStageKey, type StageDef, type StageKey } from '../../ai/prompts/stages';
import { createReadScope, scopeKey } from '../../ai/context/scope/readScope';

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
    { categoryKey: CATEGORY.narrative_goal }, { categoryKey: CATEGORY.narrative_relation },
    { categoryKey: CATEGORY.narrative_growth }, { categoryKey: CATEGORY.narrative_suspense },
    { categoryKey: CATEGORY.narrative_world }, { categoryKey: CATEGORY.narrative_theme },
    { categoryKey: CATEGORY.work },
    { categoryKey: CATEGORY.character },
    { categoryKey: CATEGORY.world },
  ],
  narrative: [
    { categoryKey: CATEGORY.world }, { categoryKey: CATEGORY.event },
    { categoryKey: CATEGORY.work },
    { categoryKey: CATEGORY.character },
    { categoryKey: CATEGORY.outline_overall },
  ],
  volume: [{ categoryKey: CATEGORY.outline_overall }, { categoryKey: CATEGORY.event }],
  chapter: [{ categoryKey: CATEGORY.outline_overall }, { categoryKey: CATEGORY.outline_volume }, { categoryKey: CATEGORY.event }],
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
    event: filled.has(CATEGORY.event),
    overall: filled.has(CATEGORY.outline_overall),
    narrative: narrativeKeys.some(key => filled.has(key)),
    volume: filled.has(CATEGORY.outline_volume),
    chapter: Number((await queryAll<{ n: number }>(db,
      'SELECT COUNT(*) AS n FROM chapters WHERE book_id = ?', [bookId]))[0]?.n ?? 0) > 0,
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
  const savedKey = normalizeStageKey(savedStageKey);
  if (savedKey) {
    const idx = progress.stages.findIndex(stage => stage.key === savedKey);
    if (idx >= 0 && progress.stages[idx].enabled &&
        !(savedKey === 'idea' && progress.stages.some(stage => stage.key === 'work' && stage.done))) {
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
      byKey.set(entry.card.categoryName === '作品' ? '作品' : `${entry.card.categoryName}:${entry.card.title}`, entry.card);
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
  if (sourceSessionId) {
    const session = await queryOne<{ book_id: string | null }>(db,
      'SELECT book_id FROM ai_sessions WHERE id = ?', [sourceSessionId]);
    if (!session) throw new Error('灵感会话不存在。');
    if (session.book_id) return session.book_id;
  }
  const title = cleanBookTitle(workCard.title) || '未命名作品';
  const bookId = await createBookWithPresets(db, { title, status: 'writing',
    initialize: async (tx, id) => {
      const session = sourceSessionId ? await queryOne<{
        book_id: string | null; config_json: string; stage_key: string | null;
      }>(tx, 'SELECT book_id, config_json, stage_key FROM ai_sessions WHERE id = ?', [sourceSessionId]) : null;
      if (sourceSessionId && (!session || session.book_id)) throw new Error('会话已绑定作品，请重新打开。');
      const refs: ContentRef[] = [];
      for (const card of cards) {
        const itemId = await writeCreationCard(tx, id, { ...card, id: undefined,
          title: card.categoryName === '作品' ? title : card.title });
        refs.push({ kind: 'card', id: itemId });
      }
      if (sourceSessionId && session) {
        const config = parseSessionConfig(session.config_json);
        config.adoptedRefs = mergeContentRefs(config.adoptedRefs ?? [], refs);
        await run(tx, 'UPDATE ai_sessions SET book_id = ?, config_json = ?, updated_at = ? WHERE id = ?',
          [id, serializeSessionConfig(config), now(), sourceSessionId]);
        // Only carry unbound planning history without selected material into the new book.
        const oldKey = scopeKey(createReadScope({ bookId: null, stageKey: session.stage_key }));
        const newKey = scopeKey(createReadScope({ bookId: id, stageKey: session.stage_key }));
        const messages = await queryAll<{ id: string; context_json: string | null }>(tx,
          'SELECT id, context_json FROM ai_messages WHERE session_id = ?', [sourceSessionId]);
        for (const message of messages) {
          if (!message.context_json) continue;
          let context: Record<string, unknown>;
          try { context = JSON.parse(message.context_json); } catch { continue; }
          if (!context || context.scopeKey !== oldKey) continue;
          await run(tx, 'UPDATE ai_messages SET context_json = ? WHERE id = ?',
            [JSON.stringify({ ...context, scopeKey: newKey }), message.id]);
        }
      }
    },
  });
  return bookId;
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
  const id = await adoptMessageCard(db, input);
  const refs: ContentRef[] = [{ kind: 'card', id }];
  return refs;
}


export { STAGES, normalizeStageKey };
