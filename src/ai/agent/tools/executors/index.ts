import type { DB } from '@op-engineering/op-sqlite';
import { cardPreview, extractAttributes, readSections, sectionTitles } from '../../../../lib/cardAttributes';
import { parseAliases } from '../../../../lib/aliases';
import { splitCardModule } from '../../../../lib/cardModule';
import { CONTEXT_MAX_CHARS } from '../../../../lib/contentRefs';
import { escapeLike, queryAll, queryOne } from '../../../../db/sql';
import { matchExcerpt, rankCardMatches } from '../../../retrieval/cardSearch';
import { isBookRetrievalTool, BOOK_NOT_BOUND_ERROR } from '../permissions';
import { classifyToolFailure, toolError } from './toolErrors';

export type ToolContext = { db: DB; bookId: string | null; stageKey?: string | null };

const SEARCH_LIMIT = 20;

function truncate(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > CONTEXT_MAX_CHARS ? trimmed.slice(0, CONTEXT_MAX_CHARS) : trimmed;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

type CardRow = {
  id: string;
  title: string;
  content_md: string;
  aliases_json?: string | null;
  updated_at?: number;
  category_key: string | null;
  category_name: string;
};

function cardSummary(row: CardRow): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    category: row.category_name,
    aliases: parseAliases(row.aliases_json),
    preview: cardPreview(row.content_md, row.category_key),
    attrs: extractAttributes(row.content_md, row.category_key),
    chars: row.content_md.length,
  };
}

async function resolveCategoryId(
  db: DB,
  bookId: string,
  category: string,
): Promise<{ id: string; key: string | null; name: string } | null> {
  return queryOne(
    db,
    `SELECT id, key, name FROM lore_categories
      WHERE book_id = ? AND (key = ? OR name = ?)
      LIMIT 1`,
    [bookId, category, category],
  );
}

async function listCategories(ctx: ToolContext): Promise<unknown> {
  if (!ctx.bookId) {
    return { categories: [] };
  }
  const rows = await queryAll<{ key: string | null; name: string; view: string; count: number }>(
    ctx.db,
    `SELECT c.key AS key, c.name AS name, c.view AS view, COUNT(i.id) AS count
       FROM lore_categories c
       LEFT JOIN lore_items i ON i.category_id = c.id AND i.book_id = c.book_id
      WHERE c.book_id = ?
      GROUP BY c.id
      ORDER BY c.sort ASC, c.created_at ASC`,
    [ctx.bookId],
  );
  return {
    categories: rows.map(row => ({
      key: row.key,
      name: row.name,
      view: row.view,
      count: Number(row.count ?? 0),
    })),
  };
}

async function runSearch(
  ctx: ToolContext,
  categoryId: string | null,
  query: string,
  scope: 'title' | 'body' | 'both',
): Promise<CardRow[]> {
  const where: string[] = ['i.book_id = ?'];
  const params: (string | number)[] = [ctx.bookId ?? ''];
  if (categoryId) {
    where.push('i.category_id = ?');
    params.push(categoryId);
  }
  if (query) {
    const like = `%${escapeLike(query)}%`;
    if (scope === 'title') {
      where.push("(i.title LIKE ? ESCAPE '\\' OR i.aliases_json LIKE ? ESCAPE '\\')");
      params.push(like, like);
    } else if (scope === 'body') {
      where.push("i.content_md LIKE ? ESCAPE '\\'");
      params.push(like);
    } else {
      where.push("(i.title LIKE ? ESCAPE '\\' OR i.aliases_json LIKE ? ESCAPE '\\' OR i.content_md LIKE ? ESCAPE '\\')");
      params.push(like, like, like);
    }
  }
  return queryAll<CardRow>(
    ctx.db,
    `SELECT i.id AS id, i.title AS title, i.content_md AS content_md,
            i.aliases_json AS aliases_json, i.updated_at AS updated_at,
            c.key AS category_key, c.name AS category_name
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE ${where.join(' AND ')}
      ORDER BY i.updated_at DESC
      LIMIT 500`,
    params,
  );
}

async function searchCards(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  if (!ctx.bookId) {
    return { count: 0, items: [] };
  }
  const query = asString(args.query).trim();
  const category = asString(args.category).trim();
  const scopeRaw = asString(args.in).trim().toLowerCase();

  let categoryId: string | null = null;
  if (category) {
    const resolved = await resolveCategoryId(ctx.db, ctx.bookId, category);
    if (!resolved) {
      return { count: 0, items: [], note: `未找到分类「${category}」` };
    }
    categoryId = resolved.id;
  }

  if (!query) {
    const rows = await runSearch(ctx, categoryId, '', 'both');
    return { count: rows.length, items: rows.slice(0, SEARCH_LIMIT).map(cardSummary) };
  }

  const scope: 'title' | 'body' | 'both' =
    scopeRaw === 'title' || scopeRaw === 'body' || scopeRaw === 'both' ? scopeRaw : 'both';

  // A default identity lookup checks titles and aliases first. Only when that
  // produces no match do we broaden to body text, avoiding noisy mentions.
  const titleRows = scope === 'body' ? [] : await runSearch(ctx, categoryId, query, 'title');
  const titleMatches = rankCardMatches(titleRows, query, false);
  if (scope === 'title') {
    return {
      count: titleMatches.length,
      items: titleMatches.slice(0, SEARCH_LIMIT).map(row => ({
        ...cardSummary(row),
        matchedBy: row.match.matchedBy,
        ...(row.match.matchedAlias ? { matchedAlias: row.match.matchedAlias } : {}),
      })),
    };
  }
  if (scope !== 'body' && scopeRaw === '' && titleMatches.length > 0) {
    return {
      count: titleMatches.length,
      items: titleMatches.slice(0, SEARCH_LIMIT).map(row => ({
        ...cardSummary(row),
        matchedBy: row.match.matchedBy,
        ...(row.match.matchedAlias ? { matchedAlias: row.match.matchedAlias } : {}),
      })),
    };
  }

  const rows = scope === 'body'
    ? await runSearch(ctx, categoryId, query, 'body')
    : await runSearch(ctx, categoryId, query, 'both');
  const matches = rankCardMatches(rows, query, true);
  return {
    count: matches.length,
    items: matches.slice(0, SEARCH_LIMIT).map(row => ({
      ...cardSummary(row),
      matchedBy: row.match.matchedBy,
      ...(row.match.matchedBy === 'body' ? { excerpt: matchExcerpt(row.content_md, query) } : {}),
      ...(row.match.matchedAlias ? { matchedAlias: row.match.matchedAlias } : {}),
    })),
  };
}

async function listCards(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  if (!ctx.bookId) {
    return { items: [] };
  }
  const category = asString(args.category).trim();
  const resolved = category ? await resolveCategoryId(ctx.db, ctx.bookId, category) : null;
  if (!resolved) {
    return { items: [], note: category ? `未找到分类「${category}」` : '请提供分类' };
  }
  const rows = await queryAll<{ id: string; title: string }>(
    ctx.db,
    'SELECT id, title FROM lore_items WHERE category_id = ? ORDER BY pinned DESC, sort ASC, created_at ASC',
    [resolved.id],
  );
  return { category: resolved.name, items: rows };
}

async function readCard(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const id = asString(args.id).trim();
  if (!id) {
    return { error: '缺少 id' };
  }
  const row = await queryOne<CardRow>(
    ctx.db,
    `SELECT i.id AS id, i.title AS title, i.content_md AS content_md,
            c.key AS category_key, c.name AS category_name
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE i.id = ? AND i.book_id = ?`,
    [id, ctx.bookId ?? ''],
  );
  if (!row) {
    return { error: `未找到卡片 ${id}（或不属于本书）` };
  }
  const wanted = Array.isArray(args.sections)
    ? (args.sections as unknown[]).map(asString).filter(Boolean).slice(0, 10)
    : [];
  if (wanted.length > 0) {
    const { sections, missing } = readSections(row.content_md, wanted);
    return {
      id: row.id,
      title: row.title,
      category: row.category_name,
      sections: Object.fromEntries(Object.entries(sections).map(([key, body]) => [key, truncate(body)])),
      ...(missing.length > 0 ? { missingSections: missing, availableSections: sectionTitles(row.content_md) } : {}),
    };
  }
  return {
    id: row.id,
    title: row.title,
    category: row.category_name,
    sections: sectionTitles(row.content_md),
    content: truncate(row.content_md),
  };
}

async function readTemplate(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const id = asString(args.id).trim();
  const key = asString(args.key).trim();
  if (!id && !key) {
    return { error: '缺少 id 或 key' };
  }
  const row = id
    ? await queryOne<{ name: string; content: string }>(
        ctx.db,
        'SELECT name, content FROM md_templates WHERE id = ? LIMIT 1',
        [id],
      )
    : await queryOne<{ name: string; content: string }>(
        ctx.db,
        'SELECT name, content FROM md_templates WHERE key = ? OR name = ? LIMIT 1',
        [key, key],
      );
  if (!row) {
    return { error: `未找到模板「${id || key}」` };
  }
  const parts = splitCardModule(row.content);
  const part = asString(args.part);
  return {
    name: row.name,
    content: truncate(part === 'template' ? parts.template : part === 'guide' ? parts.guide : row.content),
  };
}

async function readChapter(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const id = asString(args.id).trim();
  if (!id) {
    return { error: '缺少 id' };
  }
  const row = await queryOne<{ title: string; content: string; outline: string }>(
    ctx.db,
    'SELECT title, content, outline FROM chapters WHERE id = ? AND book_id = ?',
    [id, ctx.bookId ?? ''],
  );
  if (!row) {
    return { error: `未找到章节 ${id}` };
  }
  return { id, title: row.title, content: truncate(row.content) };
}

const EXECUTORS: Record<
  string,
  (ctx: ToolContext, args: Record<string, unknown>) => Promise<unknown>
> = {
  list_categories: ctx => listCategories(ctx),
  search_cards: searchCards,
  list_cards: listCards,
  read_card: readCard,
  read_template: readTemplate,
  read_chapter: readChapter,
};

/**
 * Execute one read tool. Errors are returned in a stable, machine-readable
 * envelope so Runtime can distinguish recoverable failures from hard stops.
 * Successful payloads keep their existing JSON shape for model compatibility.
 */
export async function executeTool(
  name: string,
  rawArgs: string,
  ctx: ToolContext,
): Promise<string> {
  const executor = EXECUTORS[name];
  if (!executor) {
    return toolError('unknown_tool', `未知工具 ${name}`);
  }
  if (isBookRetrievalTool(name) && !ctx.bookId) {
    return toolError('permission_denied', BOOK_NOT_BOUND_ERROR);
  }

  let args: Record<string, unknown> = {};
  if (rawArgs && rawArgs.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawArgs);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return toolError('invalid_arguments', '工具参数必须是 JSON 对象');
      }
      args = parsed as Record<string, unknown>;
    } catch {
      return toolError('invalid_arguments', `参数不是合法 JSON：${rawArgs.slice(0, 120)}`);
    }
  }

  try {
    const result = await executor(ctx, args);
    if (result && typeof result === 'object' && 'error' in result) {
      const message = String((result as { error: unknown }).error);
      const classified = classifyToolFailure(message);
      return toolError(classified.errorCode, classified.error, classified.retryable);
    }
    return JSON.stringify(result) ?? 'null';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const classified = classifyToolFailure(message);
    return toolError(classified.errorCode, classified.error, classified.retryable);
  }
}
