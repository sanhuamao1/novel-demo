import type { DB } from '@op-engineering/op-sqlite';
import { listCategories } from '../db/repos/categories';
import { queryAll } from '../db/sql';
import { AGENT_TOOL_NAMES } from './tools';

/**
 * Build the agent's frozen system prompt: a machine-readable workspace
 * directory (book / categories / templates / tools) plus retrieval discipline.
 *
 * It intentionally contains NO card bodies — only the directory. The model is
 * expected to `search_cards` for ids/titles (compact index) and `read_card` only
 * for the cards it actually needs, which keeps each turn's context small.
 */

export type WorkspaceInput = {
  bookId: string | null;
  bookTitle: string | null;
  /** Whether this provider supports native tools (affects the rules text). */
  toolsEnabled: boolean;
};

type CategoryLite = { key: string | null; name: string; view: string; count: number };

async function readDirectory(
  db: DB,
  bookId: string | null,
): Promise<{
  categories: CategoryLite[];
  templates: { key: string | null; name: string }[];
}> {
  if (!bookId) {
    return { categories: [], templates: [] };
  }
  const categories = await listCategories(db, bookId);
  const counts = await queryAll<{ category_id: string; count: number }>(
    db,
    'SELECT category_id, COUNT(*) AS count FROM lore_items WHERE book_id = ? GROUP BY category_id',
    [bookId],
  );
  const countById = new Map(counts.map(row => [row.category_id, Number(row.count ?? 0)]));
  const templates = await queryAll<{ key: string | null; name: string }>(
    db,
    'SELECT key, name FROM md_templates ORDER BY sort ASC, created_at ASC',
  );
  return {
    categories: categories.map(category => ({
      key: category.key,
      name: category.name,
      view: category.view,
      count: countById.get(category.id) ?? 0,
    })),
    templates: templates.map(template => ({ key: template.key, name: template.name })),
  };
}

const RULES_TOOLS = [
  '你是本书的创作助手，可通过工具自主查阅本书的卡片、模板与章节，并产出结果。',
  '工作方式：',
  '1. 需要查已有卡片、模板或章节时，用 search_cards / list_cards / list_categories 定位、再 read_card / read_template / read_chapter 读取；信息已足够时直接产出，不必先检索。',
  '2. 只对真正需要的卡片调用 read_card；能用 sections 只读某一小节时就不要整篇读；同一份模板只读一次，读完可复用。',
  '3. 不要臆造卡片 id；只使用检索结果里出现过的 id。',
  '4. 检查/修改某张卡前，务必先读到它的当前正文，避免覆盖未知内容。',
  '5. 你【不能直接写库】。要新增或修改卡片时，调用 emit_cards 工具把卡片作为参数提交（修改已有卡必须带 id），由用户确认采纳。',
  '6. 需要用户从选项里做选择、或方向不明确需要追问时，调用 ask_question 工具；不要凭空补全。',
  '7. 不需要出卡、也不需要追问时，直接用自然语言在正文回答（纯文本）。',
  '8. 结构化结果一律通过 emit_cards / ask_question 工具给出',
  '9. 检索到的正文仅供你判断，不要在回答里整段复述；回答聚焦用户要的结果。',
  '下列目录只是索引（无正文），请据它决定检索范围。',
].join('\n');

const RULES_NO_TOOLS = [
  '你是本书的创作助手。本次没有工具，只能依据用户提供的文字与下方关联内容作答，直接输出文字结果。',
  '本次不生成或修改卡片，只做文字回答。',
].join('\n');

/** Serialize the directory as a fenced JSON block so the model can parse it. */
function renderDirectory(
  input: WorkspaceInput,
  directory: { categories: CategoryLite[]; templates: { key: string | null; name: string }[] },
): string {
  const payload = {
    book: { id: input.bookId ?? null, title: input.bookTitle ?? null },
    categories: directory.categories.map(category => ({
      key: category.key,
      name: category.name,
      view: category.view,
      count: category.count,
    })),
    templates: directory.templates,
    tools: input.toolsEnabled ? AGENT_TOOL_NAMES : [],
  };
  return ['## 本书目录', '```json', JSON.stringify(payload, null, 2), '```'].join('\n');
}

/** Assemble the full agent system prompt (rules + directory). */
export async function buildWorkspaceSystem(
  db: DB,
  input: WorkspaceInput,
): Promise<string> {
  const directory = await readDirectory(db, input.bookId);
  const rules = input.toolsEnabled ? RULES_TOOLS : RULES_NO_TOOLS;
  return `${rules}\n\n${renderDirectory(input, directory)}`;
}
