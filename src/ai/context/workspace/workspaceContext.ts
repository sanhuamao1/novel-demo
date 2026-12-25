import type { DB } from '@op-engineering/op-sqlite';
import { listCategories } from '../../../db/repos/categories';
import { queryAll, queryOne } from '../../../db/sql';
import { splitCardModule } from '../../../lib/cardModule';
import type { ReadView } from '../scope/readView';

/**
 * Build the agent's current system prompt: a machine-readable workspace
 * directory (book / categories / templates / tools) plus retrieval discipline.
 *
 * It intentionally contains NO card bodies — only the directory. The model is
 * expected to `search_cards` for ids/titles (compact index) and `read_card` only
 * for the cards it actually needs, which keeps each turn's context small.
 */

export type WorkspaceInput = {
  bookId: string | null;
  bookTitle: string | null;
  stageKey: string | null;
  /** Whether this provider supports native tools (affects the rules text). */
  toolsEnabled: boolean;
  /** Tool names actually available this turn (already permission-filtered). */
  allowedTools: string[];
};

type CategoryLite = { key: string | null; name: string; view: string; count: number };

async function readDirectory(
  db: DB,
  bookId: string | null,
  view?: ReadView,
): Promise<{
  categories: CategoryLite[];
  templates: { key: string | null; name: string }[];
}> {
  const templates = await queryAll<{ key: string | null; name: string }>(
    db,
    'SELECT key, name FROM md_templates ORDER BY sort ASC, created_at ASC',
  );
  const templateList = templates.map(template => ({ key: template.key, name: template.name }));
  if (!bookId) {
    return { categories: [], templates: templateList };
  }
  const categories = await listCategories(db, bookId);
  const counts = await queryAll<{ category_id: string; count: number }>(
    db,
    'SELECT category_id, COUNT(*) AS count FROM lore_items WHERE book_id = ? GROUP BY category_id',
    [bookId],
  );
  const countById = new Map(counts.map(row => [row.category_id, Number(row.count ?? 0)]));
  const countByKey = new Map<string, number>();
  for (const card of view?.cards ?? []) {
    const key = card.category_key ?? card.category_name;
    countByKey.set(key, (countByKey.get(key) ?? 0) + 1);
  }
  return {
    categories: categories.map(category => ({
      key: category.key,
      name: category.name,
      view: category.view,
      count: view ? countByKey.get(category.key ?? category.name) ?? 0 : countById.get(category.id) ?? 0,
    })),
    templates: templateList,
  };
}

/**
 * Templates used deterministically by the current stage are loaded once while
 * the session system snapshot is built. The model receives the complete
 * template (skeleton + guide) in its fixed context and should not call
 * read_template again for that stage template.
 *
 * Keep this mapping intentionally explicit: an unknown stage must not cause
 * every template in the library to be loaded into the prompt.
 */
const STAGE_TEMPLATE_KEYS: Record<string, string[]> = {
  work: ['work', 'narrative_relation', 'narrative_growth', 'narrative_suspense', 'narrative_world', 'narrative_goal'],
  character: ['character', 'narrative_growth', 'narrative_relation'],
  narrative: [
    'narrative_goal', 'narrative_relation', 'narrative_growth',
    'narrative_suspense', 'narrative_world', 'narrative_theme',
  ],
};

async function readStageTemplates(db: DB, stageKey: string | null): Promise<string> {
  const keys = stageKey ? STAGE_TEMPLATE_KEYS[stageKey] ?? [] : [];
  if (!keys.length) return '';
  const sections: string[] = [];
  for (const key of keys) {
    const row = await queryOne<{ name: string; content: string }>(
      db,
      'SELECT name, content FROM md_templates WHERE key = ? LIMIT 1',
      [key],
    );
    if (!row) {
      sections.push(`### ${key}（模板未找到）\n当前模板库中不存在该模板。不得自行伪造模板字段；可按阶段规则处理并明确缺失。`);
      continue;
    }
    const parts = splitCardModule(row.content);
    sections.push([
      `### ${row.name}（key: ${key}）`,
      '#### 模板结构',
      parts.template,
      parts.guide ? `#### 生成指南\n${parts.guide}` : '',
    ].filter(Boolean).join('\n\n'));
  }
  return sections.length ? `## 当前阶段预加载模板\n以下模板已由程序加载并固定在本会话上下文中。直接使用，不要再次调用 read_template 读取这些模板。\n\n${sections.join('\n\n---\n\n')}` : '';
}

const RULES_TOOLS = [
  '你是当前创作工作区的 AI 助手。你可以根据当前允许的工具访问资料并完成创作任务。',
  '',
  '【资料使用原则】',
  '1. 优先使用当前对话中已经提供的信息，不要重复检索已知内容。',
  '2. 检索是按需使用的能力，不是每次创作都必须执行的步骤。',
  '3. 只有用户任务确实依赖已有资料时才调用检索工具。',
  '4. 当前工具目录是实际权限范围，不得尝试使用未提供的工具。',
  '',
  '【资料真实性】',
  '5. 只有工具真实返回的数据库记录才属于已有资料。',
  '6. 不得编造卡片 ID、分类、章节或检索结果。',
  '7. 检索为空时，明确认为当前没有找到对应资料。',
  '8. AI 自主推导的内容属于新设计，不得伪装成已有资料。',
  '9. 全局模板仅描述结构与填写规范，不代表当前作品已经存在对应卡片。',
  '',
  '【检索方式】',
  '10. 按名称定位时优先使用 search_cards 的标题匹配。',
  '11. 按内容寻找资料时才使用正文匹配。',
  '12. 需要列出某个分类全部卡片时使用 list_cards。',
  '13. 只有需要确认分类范围时才使用 list_categories。',
  '14. 先定位候选，再使用 read_card 读取必要正文。',
  '15. 能使用 sections 局部读取时，不要读取整张卡片。',
  '16. 只读取当前任务真正需要的资料。',
  '',
  '【更新已有资料】',
  '17. 修改已有卡片前，必须读取当前正文。',
  '18. 更新已有卡片必须使用真实 ID，并提交完整更新正文。',
  '19. 新建与更新必须正确区分。',
  '',
  '【结果输出】',
  '20. 新建或修改卡片时使用 emit_cards。',
  '21. 需要作者决定重大创作方向时才使用 ask_question。',
  '22. 不需要工具时直接使用自然语言回答。',
  '23. 所有结构化结果必须通过对应终端工具提交。',
  '',
  '下方目录只用于了解当前工作区的资料范围，不包含卡片正文。',
].join('\n');

const RULES_NO_BOOK = [
  '当前尚未绑定作品。',
  '',
  '当前没有可供检索的作品卡片、分类或章节。',
  '不得调用作品资料检索工具。',
  '可以使用允许的全局模板读取能力。',
  '创作应以当前对话和用户提供的灵感为依据。',
].join('\n');

const RULES_BOOK_BOUND = [
  '当前已绑定作品。',
  '',
  '可以在当前作品范围内按需检索资料。',
  '所有检索必须限定当前作品。',
  '不得访问其他作品的资料。',
].join('\n');

const RULES_NO_TOOLS = [
  '你是本书的创作助手。本次没有工具，只能依据用户提供的文字与下方关联内容作答，直接输出文字结果。',
  '本次不生成或修改卡片，只做文字回答。',
].join('\n');

function workspaceRules(input: WorkspaceInput): string {
  if (!input.toolsEnabled) {
    return RULES_NO_TOOLS;
  }
  const status = input.bookId ? RULES_BOOK_BOUND : RULES_NO_BOOK;
  return `${RULES_TOOLS}\n\n${status}`;
}

/** Serialize the directory as a fenced JSON block so the model can parse it. */
function renderDirectory(
  input: WorkspaceInput,
  directory: { categories: CategoryLite[]; templates: { key: string | null; name: string }[] },
): string {
  const payload = {
    book: { id: input.bookId ?? null, title: input.bookTitle ?? null },
    stage: input.stageKey ?? null,
    categories: directory.categories.map(category => ({
      key: category.key,
      name: category.name,
      view: category.view,
      count: category.count,
    })),
    templates: directory.templates,
    tools: input.toolsEnabled ? input.allowedTools : [],
  };
  return ['## 本书目录', '```json', JSON.stringify(payload, null, 2), '```'].join('\n');
}

/** Assemble the full agent system prompt (rules + directory). */
export async function buildWorkspaceSystem(
  db: DB,
  input: WorkspaceInput,
  view?: ReadView,
): Promise<string> {
  const directory = await readDirectory(db, input.bookId, view);
  const rules = workspaceRules(input);
  const stageTemplates = await readStageTemplates(db, input.stageKey);
  return [rules, renderDirectory(input, directory), stageTemplates].filter(Boolean).join('\n\n');
}
