import type { DB } from '@op-engineering/op-sqlite';
import type { ChatTool } from '../../lib/aiRequest';
import { extractAttributes, readSections, sectionTitles } from '../../lib/cardAttributes';
import { CONTEXT_MAX_CHARS } from '../../lib/contentRefs';
import { escapeLike, queryAll, queryOne } from '../../db/sql';
import { rankCardMatches } from '../../lib/cardSearch';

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

export type ToolContext = { db: DB; bookId: string | null; stageKey?: string | null };

export type ToolPermissionContext = { bookId: string | null; stageKey?: string | null };

type JsonSchema = Record<string, unknown>;

function tool(name: string, description: string, parameters: JsonSchema): ChatTool {
  return { type: 'function', function: { name, description, parameters } };
}

const SEARCH_LIMIT = 20;

/** Tools that read this book's own cards/chapters and require a bound book. */
const BOOK_RETRIEVAL_TOOL_NAMES = new Set([
  'list_categories',
  'search_cards',
  'list_cards',
  'read_card',
  'read_chapter',
]);

export function isBookRetrievalTool(name: string): boolean {
  return BOOK_RETRIEVAL_TOOL_NAMES.has(name);
}

export const BOOK_NOT_BOUND_ERROR =
  '当前会话尚未绑定作品，无法检索作品资料。\n请根据当前对话和灵感继续完成创作。';

/** Retrieval tools (executed against the DB). */
export const RETRIEVAL_TOOLS: ChatTool[] = [
  tool(
    'list_categories',
    '列出当前作品真实存在的分类及其卡片数量。\n\n仅在需要了解当前作品分类结构时使用。\n不需要为了查找某张卡片而先调用本工具。',
    { type: 'object', properties: {}, required: [] },
  ),
  tool(
    'search_cards',
    '在当前作品中查找已经存在的卡片，只返回精简索引。\n\n' +
      '适用：\n' +
      '- 根据人物、地点、组织等名称查找卡片。\n' +
      '- 根据已有设定内容查找相关卡片。\n' +
      '- 确认某个设定是否已经存在。\n\n' +
      '使用：\n' +
      '- 按名称查找优先匹配卡片标题和别名。\n' +
      '- 按内容查找使用 body。\n' +
      '- 需要同时匹配标题和正文时使用 both。\n' +
      '- 需要限制分类时传入 category。\n\n' +
      '不适用：\n' +
      '- 用户要求设计一个新设定。\n' +
      '- 用户要求根据灵感生成内容。\n' +
      '- 当前对话已经提供所需资料。\n\n' +
      '返回为空代表没有找到匹配的现有卡片。\n' +
      '不得根据推测补造检索结果。',
    {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词；默认优先匹配标题和别名，无命中再匹配正文' },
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
    '列出当前作品某个分类中已经存在的全部卡片。\n只返回真实存在的卡片 ID 和标题。\n\n' +
      '仅当用户需要查看某分类全部卡片，\n' +
      '或当前任务确实需要了解该分类已有内容时使用。\n\n' +
      '不得用于寻找一个确定名称的卡片。',
    {
      type: 'object',
      properties: { category: { type: 'string', description: '分类 key 或名称' } },
      required: ['category'],
    },
  ),
  tool(
    'read_card',
    '读取当前作品中一张真实存在的卡片。\n\n' +
      'ID 必须来自当前会话之前的真实检索结果。\n' +
      '优先使用 sections 读取必要小节。\n' +
      '只有确实需要完整内容时才读取全文。\n' +
      '不得编造卡片 ID。',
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
    '读取全局模板及其内部生成指引。\n\n' +
      '模板用于了解卡片结构和填写规范。\n' +
      '模板不代表当前作品中已经存在对应卡片。\n' +
      '即使当前没有绑定作品，也允许读取模板。',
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
    '读取当前作品中真实存在的章节正文。\n\n' +
      '仅在用户任务依赖已有章节内容时使用。\n' +
      '不得虚构章节 ID 或读取其他作品的章节。',
    {
      type: 'object',
      properties: { id: { type: 'string', description: '章节 id' } },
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
      '- id 以检索结果（search_cards / read_card 等）里给出的卡片 id 为准；无法确认 id 时按新建处理（不带 id）。\n' +
      '【内容质量要求】\n' +
      '- 产出内容必须以用户提供的灵感和已经确认的信息为依据。\n' +
      '- 可以自主补充合理设定，但不能改变用户明确确定的核心前提。\n' +
      '- 不要为了填充字段而制造无意义的复杂内容。\n' +
      '- 不要将推测或推荐描述为用户已经确认的事实。\n' +
      '- 设定之间必须保持逻辑一致。\n' +
      '- 重要人物动机必须能够解释其行为。\n' +
      '- 核心冲突必须具有合理的产生原因。\n' +
      '- 故事前提、主角目标和主要阻碍之间必须存在明确联系。\n' +
      '- 不确定但不影响作品成立的内容可以暂时保留。',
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
    `向作者确认重要创作决策的工具。

仅当存在无法在不改变作者创作意图的前提下合理决定的重大事项时使用。

使用前必须先进行独立分析：
- 是否可以根据已有信息合理推导？
- 是否可以由 AI 选择更合理的方案？
- 不同答案是否会明显改变作品定位、核心冲突或故事发展？

如果可以合理推导，不要提问。
如果只是普通设定缺失，不要提问。
如果用户要求直接生成，不要提问。

适合询问的内容：
- 故事核心发展方向。
- 会明显改变主线的关键选择。
- 具有重大影响的核心设定。
- 需要作者明确表达偏好的创作决策。

每次只询问一个核心决策。
提供有实质差异的候选方案。
必须提供 AI 推荐方案，并通过 recommended 标记。
推荐方案应当符合当前灵感和故事逻辑。

允许用户自定义或暂时跳过。
用户回答后继续创作，不重复询问已确认事项。

不设置固定访谈轮数。
本工具用于解决真正需要作者决定的问题，不用于收集所有缺失信息。`,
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

/**
 * Tools allowed for a session context. Without a bound book, only global
 * template reading and the terminal tools remain; book-scoped retrieval tools
 * are withheld. Other stages keep the full set once a book is bound.
 */
export function getAgentTools(context: ToolPermissionContext): ChatTool[] {
  const hasBook = !!context.bookId;
  if (hasBook) {
    return AGENT_TOOLS;
  }
  return AGENT_TOOLS.filter(item => !isBookRetrievalTool(item.function.name));
}

export function getAgentToolNames(context: ToolPermissionContext): string[] {
  return getAgentTools(context).map(item => item.function.name);
}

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
    scopeRaw === 'title' || scopeRaw === 'body' || scopeRaw === 'both' ? scopeRaw : 'title';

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
  if (isBookRetrievalTool(name) && !ctx.bookId) {
    return JSON.stringify({ error: BOOK_NOT_BOUND_ERROR });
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
