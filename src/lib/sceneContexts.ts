import type { DB } from '@op-engineering/op-sqlite';
import { listCategories } from '../db/repos/categories';
import { getDocumentItem } from '../db/repos/items';
import type { SceneEntryGroup } from './sceneRole';

/**
 * "前置环境" — runtime context a scene can opt into injecting into its system
 * prompt. The stored keys are:
 *   - `'chapter'` (the only static key): the current chapter, supplied by the
 *     editor at runtime (chapters have no category row).
 *   - a document-category id (作品 / 世界观 / custom document categories),
 *     resolved dynamically from the current book so renames keep working.
 *
 * A scene stores these in `scenes.context_json` (a JSON array). Which keys are
 * *selectable* depends on the entry point (see `listSceneContextOptions`), and
 * which resolve to actual text depends on what runtime data is available.
 */

export const CHAPTER_CONTEXT_KEY = 'chapter';

/** Chapters longer than this are truncated before being injected. */
export const CONTEXT_MAX_CHARS = 12_000;

export type SceneContextScope = 'chapter' | 'book';

export type SceneContextOption = {
  key: string;
  label: string;
  scope: SceneContextScope;
};

/** Title + body of the chapter the scene is running against (if any). */
export type RuntimeChapterContext = { title: string; content: string };

export type RuntimeContext = {
  chapter?: RuntimeChapterContext | null;
};

/** A resolved context source ready to be fenced into the system prompt. */
export type ResolvedContextBlock = {
  key: string;
  label: string;
  content: string;
};

function truncate(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > CONTEXT_MAX_CHARS
    ? trimmed.slice(0, CONTEXT_MAX_CHARS)
    : trimmed;
}

/** Safely parse `context_json`; malformed input becomes `[]`, unknown keys kept. */
export function parseSceneContexts(raw: string | null | undefined): string[] {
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
  const out: string[] = [];
  for (const entry of parsed) {
    if (typeof entry === 'string' && entry.trim() && !out.includes(entry.trim())) {
      out.push(entry.trim());
    }
  }
  return out;
}

export function serializeSceneContexts(keys: string[]): string {
  const out: string[] = [];
  for (const key of keys) {
    const trimmed = key.trim();
    if (trimmed && !out.includes(trimmed)) {
      out.push(trimmed);
    }
  }
  return JSON.stringify(out);
}

/**
 * Selectable context options for a scene, driven by its entry group:
 *   - `idea`  → none.
 *   - `menu`  → 当前章 + the book's document categories (if `bookScoped`).
 *   - `card`  → the book's document categories (if `bookScoped`).
 * Global scenes (`bookScoped = false`) never offer document categories since
 * those are per-book; only `当前章` (menu) applies.
 */
export async function listSceneContextOptions(
  db: DB,
  args: { bookId: string | null; group: SceneEntryGroup; bookScoped: boolean },
): Promise<SceneContextOption[]> {
  const { bookId, group, bookScoped } = args;
  if (group === 'idea') {
    return [];
  }
  const out: SceneContextOption[] = [];
  if (group === 'menu') {
    out.push({ key: CHAPTER_CONTEXT_KEY, label: '当前章', scope: 'chapter' });
  }
  if (bookScoped && bookId) {
    const categories = await listCategories(db, bookId);
    for (const category of categories) {
      if (category.view === 'document') {
        out.push({ key: category.id, label: category.name, scope: 'book' });
      }
    }
  }
  return out;
}

/**
 * Resolve stored context keys into injectable blocks against the runtime data.
 * Missing sources are skipped (never throw): no runtime chapter, a chapter with
 * empty body, or a category id that no longer exists / belongs to another book.
 */
export async function resolveContextBlocks(
  db: DB,
  bookId: string | null,
  keys: string[],
  runtime: RuntimeContext = {},
): Promise<ResolvedContextBlock[]> {
  const out: ResolvedContextBlock[] = [];
  for (const key of keys) {
    if (key === CHAPTER_CONTEXT_KEY) {
      const chapter = runtime.chapter;
      if (!chapter) {
        continue;
      }
      const body = truncate(chapter.content);
      if (!body) {
        continue;
      }
      const title = chapter.title.trim() || '未命名章节';
      out.push({
        key,
        label: `当前章 · ${title}`,
        content: body,
      });
      continue;
    }
    if (!bookId) {
      continue;
    }
    const item = await getDocumentItem(db, key);
    if (!item || item.book_id !== bookId) {
      continue;
    }
    const body = truncate(item.content_md);
    if (!body) {
      continue;
    }
    out.push({ key, label: item.title, content: body });
  }
  return out;
}
