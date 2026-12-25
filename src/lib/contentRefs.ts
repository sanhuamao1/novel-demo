import type { DB } from '@op-engineering/op-sqlite';
import { queryAll, queryOne } from '../db/sql';
import type { Placement } from '../db/types';

/**
 * Associations ("关联内容") are stored as `ContentRef[]`. Only three kinds exist,
 * one per content table. `chapter` with id `'current'` is the dynamic 本章 ref:
 * its body is supplied by the caller at request time.
 */
export type ContentRef =
  | { kind: 'card'; id: string }
  | { kind: 'template'; id: string }
  | { kind: 'chapter'; id: string | 'current' };

export type RuntimeChapter = { title: string; content: string };

export type ResolvedBlock = {
  /** Source kind, so the assembler can split 关联内容 vs 骨架模板. */
  kind: 'card' | 'template' | 'chapter';
  label: string;
  content: string;
  /** Card id, exposed to the model so it can target existing cards on update. */
  refId?: string;
};

/** Chapters longer than this are truncated before being injected. */
export const CONTEXT_MAX_CHARS = 12_000;

function truncate(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > CONTEXT_MAX_CHARS
    ? trimmed.slice(0, CONTEXT_MAX_CHARS)
    : trimmed;
}

function isContentRef(value: unknown): value is ContentRef {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const source = value as Record<string, unknown>;
  if (source.kind === 'card' || source.kind === 'template') {
    return typeof source.id === 'string' && source.id.trim().length > 0;
  }
  if (source.kind === 'chapter') {
    return typeof source.id === 'string' && source.id.trim().length > 0;
  }
  return false;
}

/** Parse stored `attachments_json`; malformed entries are dropped. */
export function parseContentRefs(raw: string | null | undefined): ContentRef[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const out: ContentRef[] = [];
  for (const entry of parsed) {
    if (isContentRef(entry) && !out.some(ref => refKey(ref) === refKey(entry))) {
      out.push(entry);
    }
  }
  return out;
}

export function serializeContentRefs(refs: ContentRef[]): string {
  const out: ContentRef[] = [];
  for (const ref of refs) {
    if (!isContentRef(ref)) {
      continue;
    }
    if (!out.some(existing => refKey(existing) === refKey(ref))) {
      out.push(ref);
    }
  }
  return JSON.stringify(out);
}

export function refKey(ref: ContentRef): string {
  return `${ref.kind}:${ref.id}`;
}

/** Concatenate ref lists in order, dropping duplicates by `refKey`. */
export function mergeContentRefs(...lists: ContentRef[][]): ContentRef[] {
  const out: ContentRef[] = [];
  for (const list of lists) {
    for (const ref of list) {
      if (!out.some(existing => refKey(existing) === refKey(ref))) {
        out.push(ref);
      }
    }
  }
  return out;
}

type TemplateBlockRow = { name: string; content: string };

/** Only templates and the caller-provided current chapter can be resolved here.
 * Cards and named chapters must pass through the scoped read view.
 */
export async function resolveContentRefs(
  db: DB,
  _bookId: string | null,
  refs: ContentRef[],
  runtime: { chapter?: RuntimeChapter | null } = {},
): Promise<ResolvedBlock[]> {
  const out: ResolvedBlock[] = [];
  for (const ref of refs) {
    if (ref.kind === 'chapter' && ref.id === 'current' && runtime.chapter) {
      const body = truncate(runtime.chapter.content);
      if (body) {
        out.push({ kind: 'chapter', label: `当前章 · ${runtime.chapter.title || '未命名章节'} [草稿]`, content: body });
      }
    } else if (ref.kind === 'template') {
      const row = await queryOne<TemplateBlockRow>(db, 'SELECT name, content FROM md_templates WHERE id = ?', [ref.id]);
      if (row) {
        out.push({ kind: 'template', label: `模板 · ${row.name}`, content: truncate(row.content) });
      }
    }
  }
  return out;
}

export type RefIndexEntry = { category: string; title: string; id: string };

/**
 * Render the adopted-card index as a compact text block (empty when none).
 * Each line is an explicit `category=… title=… id=…` pointer so the model can
 * target the card by id without re-reading its body.
 */
export function renderAdoptedIndex(entries: RefIndexEntry[]): string {
  if (entries.length === 0) {
    return '';
  }
  const lines = entries.map(
    entry => `- category=${entry.category} title=${entry.title} id=${entry.id}`,
  );
  return ['[本会话已采纳卡片]', ...lines].join('\n');
}

/**
 * All content refs for a book, used when picking associations.
 */
export type ContentOptions = {
  bookId: string | null;
};

export type CardCandidate = {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  /** `lore` (设定) / `outline` (大纲) / `narrative` (叙事) — drives the picker's top-level tabs. */
  placement: Placement;
  /** `card` (card list) or `document` (single document). */
  view: 'card' | 'document';
};

export type TemplateCandidate = { id: string; name: string; kind: 'skeleton' | 'rule' };
export type ChapterCandidate = { id: string; title: string };

export type ContentCandidates = {
  cards: CardCandidate[];
  templates: TemplateCandidate[];
  chapters: ChapterCandidate[];
};

export async function listContentRefCandidates(
  db: DB,
  bookId: string,
): Promise<ContentCandidates> {
  const cards = await queryAll<CardCandidate>(
    db,
    `SELECT i.id AS id, i.title AS title, c.id AS categoryId,
            c.name AS categoryName, c.placement AS placement, c.view AS view
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE i.book_id = ?
      ORDER BY c.sort ASC, i.sort ASC, i.created_at ASC`,
    [bookId],
  );
  const templates = await queryAll<TemplateCandidate>(
    db,
    'SELECT id, name, kind FROM md_templates ORDER BY sort ASC, created_at ASC',
  );
  const chapters = await queryAll<ChapterCandidate>(
    db,
    'SELECT id, title FROM chapters WHERE book_id = ? ORDER BY sort ASC, created_at ASC',
    [bookId],
  );
  return { cards, templates, chapters };
}
