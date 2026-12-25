import { readConnections } from '../../../context/scope/readConnections';
import type { DB } from '@op-engineering/op-sqlite';
import { cardPreview, extractAttributes, readSections, sectionTitles } from '../../../../lib/cardAttributes';
import { parseAliases } from '../../../../lib/aliases';
import { splitCardModule } from '../../../../lib/cardModule';
import { CONTEXT_MAX_CHARS } from '../../../../lib/contentRefs';
import { queryOne } from '../../../../db/sql';
import { matchExcerpt, rankCardMatches } from '../../../retrieval/cardSearch';
import { isBookRetrievalTool, BOOK_NOT_BOUND_ERROR } from '../permissions';
import { classifyToolFailure, toolError } from './toolErrors';
import { createReadScope, type ReadScope } from '../../../context/scope/readScope';
import { loadReadView, type VisibleCard } from '../../../context/scope/readView';

export type ToolContext = { db: DB; bookId: string | null; stageKey?: string | null; scope?: ReadScope };

const SEARCH_LIMIT = 20;

function truncate(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > CONTEXT_MAX_CHARS ? trimmed.slice(0, CONTEXT_MAX_CHARS) : trimmed;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function scopeFor(ctx: ToolContext): ReadScope {
  if (ctx.scope && ctx.scope.bookId !== ctx.bookId) throw new Error('资料范围与作品不一致');
  return ctx.scope ?? createReadScope({ bookId: ctx.bookId, stageKey: ctx.stageKey });
}

function cardSummary(row: VisibleCard): Record<string, unknown> {
  return {
    id: row.id, title: row.title, category: row.category_name,
    source: row.source, aliases: parseAliases(row.aliases_json),
    preview: cardPreview(row.content_md, row.category_key),
    attrs: extractAttributes(row.content_md, row.category_key),
    chars: row.content_md.length,
  };
}

async function listCategories(ctx: ToolContext): Promise<unknown> {
  const view = await loadReadView(ctx.db, scopeFor(ctx));
  const categories = new Map<string, { key: string | null; name: string; count: number }>();
  for (const card of view.cards) {
    const key = card.category_key ?? card.category_name;
    const entry = categories.get(key) ?? { key: card.category_key, name: card.category_name, count: 0 };
    entry.count++;
    categories.set(key, entry);
  }
  return { categories: [...categories.values()] };
}

function matchesCategory(card: VisibleCard, category: string): boolean {
  return card.category_key === category || card.category_name === category;
}

async function searchCards(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const view = await loadReadView(ctx.db, scopeFor(ctx));
  const query = asString(args.query).trim();
  const category = asString(args.category).trim();
  const mode = asString(args.in).toLowerCase();
  const cards = view.cards.filter(card => !category || matchesCategory(card, category));
  let matches = rankCardMatches(cards, query, mode !== 'title');
  if (mode === 'body' && query) {
    matches = matches.filter(card => !!matchExcerpt(card.content_md, query))
      .map(card => ({ ...card, match: { score: 20, matchedBy: 'body' as const } }));
  } else if (!mode && query && matches.some(card => card.match.matchedBy !== 'body')) {
    matches = matches.filter(card => card.match.matchedBy !== 'body');
  }
  return { count: matches.length, items: matches.slice(0, SEARCH_LIMIT).map(card => ({
    ...cardSummary(card), matchedBy: card.match.matchedBy,
    ...(card.match.matchedBy === 'body' ? { excerpt: matchExcerpt(card.content_md, query) } : {}),
  })) };
}

async function listCards(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const category = asString(args.category).trim();
  if (!category) return { items: [], note: '请提供分类' };
  const view = await loadReadView(ctx.db, scopeFor(ctx));
  return { category, items: view.cards.filter(card => matchesCategory(card, category))
    .map(card => ({ id: card.id, title: card.title, source: card.source })) };
}

async function readCard(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const id = asString(args.id).trim();
  if (!id) return { error: '缺少 id' };
  const view = await loadReadView(ctx.db, scopeFor(ctx));
  const row = view.cards.find(card => card.id === id);
  if (!row) return { error: '卡片不存在或不在当前资料范围内' };
  const wanted = Array.isArray(args.sections) ? args.sections.map(asString).filter(Boolean).slice(0, 10) : [];
  if (wanted.length) {
    const { sections, missing } = readSections(row.content_md, wanted);
    return { id, title: row.title, category: row.category_name, source: row.source,
      sections: Object.fromEntries(Object.entries(sections).map(([key, body]) => [key, truncate(body)])),
      ...(missing.length ? { missingSections: missing, availableSections: sectionTitles(row.content_md) } : {}) };
  }
  return { id, title: row.title, category: row.category_name, source: row.source,
    sections: sectionTitles(row.content_md), content: truncate(row.content_md) };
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
  if (!id) return { error: '缺少 id' };
  const view = await loadReadView(ctx.db, scopeFor(ctx));
  const row = view.chapters.find(chapter => chapter.id === id);
  if (!row) return { error: '章节不存在或不在当前资料范围内' };
  return { id, title: row.title, source: row.source, content: truncate(row.content) };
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
  read_connections: (ctx, args) => readConnections(ctx.db, scopeFor(ctx), asString(args.id).trim() || undefined),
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
