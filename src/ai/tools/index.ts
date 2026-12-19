import type { DB } from '@op-engineering/op-sqlite';
import type { ChatTool } from '../../lib/aiRequest';
import { extractAttributes, readSections, sectionTitles } from '../../lib/cardAttributes';
import { CONTEXT_MAX_CHARS } from '../../lib/contentRefs';
import { escapeLike, queryAll, queryOne } from '../../db/sql';
import {
  cardMatchesKind,
  getItemCard,
  listRelationsByItem,
} from '../../db/repos/relations';
import { listEventPlaces, listEventsByPlace } from '../../db/repos/eventPlaces';
import {
  listEventParticipants,
  listEventsByCharacter,
} from '../../db/repos/eventParticipants';
import { listEventChapters } from '../../db/repos/eventChapters';
import { listEventVolumes } from '../../db/repos/eventVolumes';
import {
  listNarrativeBeats,
  listNarrativeBeatsByEvent,
} from '../../db/repos/narrativeBeats';

/**
 * Tools the agent may call.
 *
 * Two kinds:
 *  - Retrieval (read-only): scoped to the current book via `ToolContext.bookId`;
 *    executed by `executeTool`.
 *  - Terminal: `emit_cards` / `ask_question` carry the final structured result.
 *    They are NOT executed against the DB — `agentRuntime` intercepts them and
 *    ends the turn. This is how structured output leaves the model: through the
 *    native tool channel, never as JSON text inside `content`.
 */

export type ToolContext = { db: DB; bookId: string | null };

type JsonSchema = Record<string, unknown>;

function tool(name: string, description: string, parameters: JsonSchema): ChatTool {
  return { type: 'function', function: { name, description, parameters } };
}

const SEARCH_LIMIT = 20;

/** Retrieval tools (executed against the DB). */
export const RETRIEVAL_TOOLS: ChatTool[] = [
  tool(
    'list_categories',
    '列出本书的全部分类（设定/大纲/叙事线），含 key、名称、类型与卡片数。用于了解有哪些卡片类型可检索。返回体很小。',
    { type: 'object', properties: {}, required: [] },
  ),
  tool(
    'search_cards',
    '按关键词/分类检索卡片，只返回精简索引。默认按标题优先匹配，标题无命中才回退到正文，适合按名称定位某张卡（如改名）；需要按正文内容搜时传 in="body"，标题与正文都搜传 in="both"。先用它定位候选，再对命中的 id 调 read_card 读正文。参数都可省略。',
    {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词，匹配标题或正文；省略=不按词过滤' },
        category: { type: 'string', description: '分类 key 或名称（如 character / 人物），省略=全部分类' },
        in: {
          type: 'string',
          enum: ['title', 'body', 'both'],
          description: '匹配范围：title=仅标题，body=仅正文，both=两者。省略时按标题优先、无命中再回退正文。',
        },
      },
      required: [],
    },
  ),
  tool(
    'list_cards',
    '列出某分类下的全部卡片，只返回 id 与标题（最小索引）。分类可用 key 或名称。',
    {
      type: 'object',
      properties: { category: { type: 'string', description: '分类 key 或名称' } },
      required: ['category'],
    },
  ),
  tool(
    'read_card',
    '读取一张卡片的正文。可传 sections 只取指定小节（如 ["角色封面","基础信息"]），省略则返回全文（超长会被截断）。正文里不包含别的卡片内容。',
    {
      type: 'object',
      properties: {
        id: { type: 'string', description: '卡片 id（必须来自已返回的检索结果，比如来自 search_cards / list_cards）' },
        sections: {
          type: 'array',
          description: '要读取的小节标题（可模糊匹配）；省略=全文',
          items: { type: 'string' },
        },
      },
      required: ['id'],
    },
  ),
  tool(
    'read_template',
    '读取一个骨架模板（正文 + 末尾的 ```guide 生成指引）。可传 id（精确），或 key/名称（模糊）。用于了解某分类的标准字段结构与其生成指引。',
    {
      type: 'object',
      properties: {
        id: { type: 'string', description: '模板 id（精确匹配，优先于 key/name）' },
        key: { type: 'string', description: '模板 key 或名称' },
      },
      required: [],
    },
  ),
  tool(
    'read_chapter',
    '读取一章的正文（超长截断）。',
    {
      type: 'object',
      properties: { id: { type: 'string', description: '章节 id' } },
      required: ['id'],
    },
  ),
  tool(
    'read_relations',
    '读取一张卡片的结构化关联：通用卡片关联，以及事件参与人物/地点/章节/篇纲、叙事线元素、人物或地点参与的事件。返回稳定 id、标题、分类与关系描述，按需调用，不要一次性读取整本书。',
    {
      type: 'object',
      properties: {
        id: { type: 'string', description: '卡片 id（来自检索结果）' },
      },
      required: ['id'],
    },
  ),
];

/** Terminal tool names (carry the final result, handled by agentRuntime). */
export const TERMINAL_TOOL_NAMES = ['emit_cards', 'ask_question'] as const;
export type TerminalToolName = (typeof TERMINAL_TOOL_NAMES)[number];

export function isTerminalTool(name: string): name is TerminalToolName {
  return name === 'emit_cards' || name === 'ask_question';
}

/** Terminal tools. Their arguments ARE the structured result. */
export const TERMINAL_TOOLS: ChatTool[] = [
  tool(
    'emit_cards',
    '产出卡片时调用：把要新建或修改的卡片作为参数提交。\n' +
      '【卡片格式】\n' +
      '- 一张卡片只对应一个实体。\n' +
      '- categoryName 用分类名称本身，title 只写名称本身。\n' +
      '- 正文只含模板里的小节，顺序照模板，不增删、不合并小节。\n' +
      '- 模板里每个字段的（括号提示）只是填写说明，不是正文：删除括号内容，写成「字段：值」。\n' +
      '- 单选字段只写选中的一项；多选字段用「、」连接，不罗列全部候选。\n' +
      '- 模板末尾的 ```guide 代码块是内部生成指引，只供你判断，禁止把其内容写入正文。\n' +
      '- 无内容或无意义的字段整行删除。\n' +
      '【新建与更新】\n' +
      '- 新建卡片：item 不带 id，只给 categoryName / title / contentMd。\n' +
      '- 更新已有卡片：item 必须带 id；contentMd 写更新后的【完整正文】。\n' +
      '- id 以检索结果（search_cards / read_card 等）里给出的卡片 id 为准；无法确认 id 时按新建处理（不带 id）。',
    {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: '要产出的卡片列表',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: '更新已有卡时填其真实 id；新建卡省略' },
              categoryName: { type: 'string', description: '分类名称，如「人物」「作品」' },
              title: { type: 'string', description: '卡片标题（名称本身）' },
              contentMd: { type: 'string', description: '完整 Markdown 正文' },
            },
            required: ['categoryName', 'title', 'contentMd'],
          },
        },
      },
      required: ['items'],
    },
  ),
  tool(
    'ask_question',
    `提出一个问题并给出候选选项，一次只问一个问题，不要把多个问题塞进同一张卡。`,
    {
      type: 'object',
      properties: {
        topic: { type: 'string', description: '问题所属维度，如「主角设定」' },
        question: { type: 'string', description: '问题正文' },
        multiple: { type: 'boolean', description: '是否可多选，默认 false' },
        allowCustom: { type: 'boolean', description: '是否允许自定义输入，默认 true' },
        options: {
          type: 'array',
          description: '候选选项',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: '选项标题' },
              desc: { type: 'string', description: '选项说明（可选）' },
              recommended: { type: 'boolean', description: '是否推荐（可选）' },
            },
            required: ['label'],
          },
        },
      },
      required: ['question', 'options'],
    },
  ),
];

/** Full tool set offered to the agent: retrieval + terminal. */
export const AGENT_TOOLS: ChatTool[] = [...RETRIEVAL_TOOLS, ...TERMINAL_TOOLS];

export const AGENT_TOOL_NAMES = AGENT_TOOLS.map(item => item.function.name);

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
  category_key: string | null;
  category_name: string;
};

function cardSummary(row: CardRow): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    category: row.category_name,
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
      where.push("i.title LIKE ? ESCAPE '\\'");
      params.push(like);
    } else if (scope === 'body') {
      where.push("i.content_md LIKE ? ESCAPE '\\'");
      params.push(like);
    } else {
      where.push("(i.title LIKE ? ESCAPE '\\' OR i.content_md LIKE ? ESCAPE '\\')");
      params.push(like, like);
    }
  }
  return queryAll<CardRow>(
    ctx.db,
    `SELECT i.id AS id, i.title AS title, i.content_md AS content_md,
            c.key AS category_key, c.name AS category_name
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE ${where.join(' AND ')}
      ORDER BY i.updated_at DESC
      LIMIT ${SEARCH_LIMIT}`,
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

  // Default (in omitted) is title-first: match titles, and only fall back to
  // body text when no title hits. This keeps identity lookups (e.g. renaming a
  // character by name) from dragging in every card that merely mentions the
  // word somewhere in its body.
  if (query && !scopeRaw) {
    const byTitle = await runSearch(ctx, categoryId, query, 'title');
    if (byTitle.length > 0) {
      return { count: byTitle.length, items: byTitle.map(cardSummary) };
    }
    const byBoth = await runSearch(ctx, categoryId, query, 'both');
    return { count: byBoth.length, items: byBoth.map(cardSummary) };
  }

  const scope: 'title' | 'body' | 'both' =
    scopeRaw === 'title' || scopeRaw === 'body' || scopeRaw === 'both' ? scopeRaw : 'both';
  const rows = await runSearch(ctx, categoryId, query, scope);
  return { count: rows.length, items: rows.map(cardSummary) };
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
    ? (args.sections as unknown[]).map(asString).filter(Boolean)
    : [];
  if (wanted.length > 0) {
    const { sections, missing } = readSections(row.content_md, wanted);
    return {
      id: row.id,
      title: row.title,
      category: row.category_name,
      sections,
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
  return { name: row.name, content: truncate(row.content) };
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

async function readRelations(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown> {
  const id = asString(args.id).trim();
  if (!id) {
    return { error: '缺少 id' };
  }
  if (!ctx.bookId) {
    return { error: '未打开作品' };
  }
  const card = await getItemCard(ctx.db, id);
  if (!card || card.book_id !== ctx.bookId) {
    return { error: `未找到卡片 ${id}（或不属于本书）` };
  }
  const relations = (await listRelationsByItem(ctx.db, id)).map(row => ({
    id: row.id,
    source: { id: row.source_item_id, title: row.source_title, category: row.source_category_name },
    target: { id: row.target_item_id, title: row.target_title, category: row.target_category_name },
    direction: row.direction,
    description: row.description,
    note: row.note,
    position: row.position,
  }));
  const result: Record<string, unknown> = {
    card: { id: card.id, title: card.title, category: card.category_name },
    relations,
  };
  if (cardMatchesKind(card, 'event')) {
    const [participants, places, chapters, volumes, beats] = await Promise.all([
      listEventParticipants(ctx.db, id),
      listEventPlaces(ctx.db, id),
      listEventChapters(ctx.db, id),
      listEventVolumes(ctx.db, id),
      listNarrativeBeatsByEvent(ctx.db, id),
    ]);
    result.participants = participants.map(row => ({
      id: row.character_id,
      title: row.character_title,
      category: row.category_name,
      role: row.role,
    }));
    result.places = places.map(row => ({
      id: row.place_id,
      title: row.place_title,
      category: row.category_name,
    }));
    result.chapters = chapters.map(row => ({
      id: row.chapter_id,
      title: row.chapter_title,
    }));
    result.volumes = volumes.map(row => ({
      id: row.volume_id,
      title: row.volume_title,
      category: row.category_name,
    }));
    result.narrativeBeats = beats.map(row => ({
      id: row.id,
      lineId: row.line_id,
      lineTitle: row.line_title,
      sort: row.sort,
      changeType: row.change_type,
      changeDescription: row.change_description,
      impact: row.impact,
    }));
  }
  if (cardMatchesKind(card, 'character')) {
    result.events = (await listEventsByCharacter(ctx.db, id)).map(row => ({
      id: row.event_id,
      title: row.event_title,
      category: row.category_name,
      role: row.role,
    }));
  }
  if (cardMatchesKind(card, 'place')) {
    result.events = (await listEventsByPlace(ctx.db, id)).map(row => ({
      id: row.event_id,
      title: row.event_title,
      category: row.category_name,
    }));
  }
  if (cardMatchesKind(card, 'narrative_line')) {
    result.beats = (await listNarrativeBeats(ctx.db, id)).map(row => ({
      id: row.id,
      eventId: row.event_id,
      eventTitle: row.event_title,
      category: row.event_category_name,
      sort: row.sort,
      changeType: row.change_type,
      changeDescription: row.change_description,
      impact: row.impact,
    }));
  }
  return result;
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
  read_relations: readRelations,
};

/**
 * Execute one tool call. Always returns a JSON string (never throws) so a bad
 * argument or missing row becomes an in-band tool message the model can recover
 * from, rather than aborting the whole turn.
 */
export async function executeTool(
  name: string,
  rawArgs: string,
  ctx: ToolContext,
): Promise<string> {
  const executor = EXECUTORS[name];
  if (!executor) {
    return JSON.stringify({ error: `未知工具 ${name}` });
  }
  let args: Record<string, unknown> = {};
  if (rawArgs && rawArgs.trim()) {
    try {
      const parsed = JSON.parse(rawArgs);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      return JSON.stringify({ error: `参数不是合法 JSON：${rawArgs.slice(0, 120)}` });
    }
  }
  try {
    return JSON.stringify(await executor(ctx, args));
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
  }
}
