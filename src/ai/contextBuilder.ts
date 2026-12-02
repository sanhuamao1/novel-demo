import type { DB } from '@op-engineering/op-sqlite';
import { getScene } from '../db/repos/scenes';
import { queryAll } from '../db/sql';
import type { SceneRole } from '../db/types';
import { findRefs, type Ref } from '../lib/refs';
import { parseRelations, serializeRelations } from '../lib/relations';
import { CARD_OUTPUT_RULES, SESSION_PROTOCOL } from '../db/prompts';
import { parseSceneContexts, resolveContextBlocks, type RuntimeContext } from '../lib/sceneContexts';

export type SceneSystemCard = {
  categoryName: string;
  title: string;
  content: string;
};

export type SceneSystemTemplate = {
  name: string;
  content: string;
};

/** One referenced item, in the order it first appears in the prompt. */
export type RelatedItem =
  | ({ kind: 'card' } & SceneSystemCard)
  | ({ kind: 'template' } & SceneSystemTemplate);

export type SceneSystemInput = {
  scene: { system_prompt: string } | null;
  /** "前置环境" blocks resolved against runtime data, in config order. */
  contexts?: { label: string; content: string }[];
  /** Cards/templates in first-appearance order (already de-duplicated). */
  related?: RelatedItem[];
  /** Output-protocol block (sessions only); appended under `## 输出要求`. */
  protocol?: string | null;
};

/** Replace every `[[c:..]]` / `[[t:..]]` with its display name. */
export function inlineRefToName(md: string): string {
  const refs = findRefs(md);
  if (refs.length === 0) {
    return md;
  }
  let out = '';
  let last = 0;
  for (const ref of refs) {
    out += md.slice(last, ref.start) + ref.name;
    last = ref.end;
  }
  return out + md.slice(last);
}

/** Keep relation lines whose either endpoint is one of the bound card titles. */
export function selectRelations(text: string, titles: Iterable<string>): string[] {
  const titleSet = titles instanceof Set ? titles : new Set(titles);
  if (!text || titleSet.size === 0) {
    return [];
  }
  const parsed = parseRelations(text);
  const kept = parsed.lines.filter(
    line =>
      line.kind === 'relation' &&
      (titleSet.has(line.relation.from) || titleSet.has(line.relation.to)),
  );
  if (kept.length === 0) {
    return [];
  }
  return serializeRelations(kept)
    .split('\n')
    .filter(line => line.length > 0);
}

/**
 * Fence a block of Markdown with backticks at least one longer than the longest
 * run inside it, so content containing ``` code fences can't break out.
 */
function fenced(content: string): string {
  const longestRun = (content.match(/`+/g) ?? []).reduce(
    (max, run) => Math.max(max, run.length),
    0,
  );
  const fence = '`'.repeat(Math.max(3, longestRun + 1));
  return `${fence}\n${content.trim()}\n${fence}`;
}

function relatedLabel(item: RelatedItem): string {
  return item.kind === 'card'
    ? `${item.categoryName} · ${item.title}`
    : `模板 · ${item.name}`;
}

/**
 * Pure assembly:
 *   body → `## 前置环境` (one `### <label>` block per resolved context, content
 *   fenced) → `## 关联内容` (one `### <分类> · <标题>` block per item, in
 *   first-appearance order, content fenced) → `## 输出要求`.
 * `scene = null` means the default (system-less) chat.
 */
export function assembleSystem(input: SceneSystemInput): string | null {
  const { scene, protocol } = input;
  if (!scene) {
    return null;
  }

  const parts: string[] = [];
  const body = inlineRefToName(scene.system_prompt).trim();
  if (body) {
    parts.push(body);
  }

  const contexts = (input.contexts ?? []).filter(context => context.content.trim());
  if (contexts.length > 0) {
    const blocks = contexts
      .map(context => {
        const content = inlineRefToName(context.content).trim();
        return `### ${context.label}\n${fenced(content)}`;
      })
      .join('\n\n');
    parts.push(`## 前置环境\n\n${blocks}`);
  }

  const related = input.related ?? [];
  if (related.length > 0) {
    const blocks = related
      .map(item => {
        const label = `### ${relatedLabel(item)}`;
        const content = inlineRefToName(item.content).trim();
        return content ? `${label}\n${fenced(content)}` : label;
      })
      .join('\n\n');
    parts.push(`## 关联内容\n\n${blocks}`);
  }

  if (protocol && protocol.trim()) {
    parts.push(`## 输出要求\n${protocol.trim()}`);
  }

  return parts.join('\n\n');
}

type CardRow = {
  id: string;
  category_name: string;
  title: string;
  content_md: string;
};

type TemplateRow = {
  id: string;
  name: string;
  kind: string;
  content: string;
};

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/** Unique refs in first-appearance order (both card and template). */
function uniqueRefsInOrder(md: string): Ref[] {
  const seen = new Set<string>();
  const out: Ref[] = [];
  for (const ref of findRefs(md)) {
    const key = `${ref.kind}:${ref.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(ref);
  }
  return out;
}

async function loadCards(db: DB, ids: string[]): Promise<Map<string, CardRow>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await queryAll<CardRow>(
    db,
    `SELECT i.id AS id, i.title AS title, i.content_md AS content_md, c.name AS category_name
       FROM lore_items i
       JOIN lore_categories c ON c.id = i.category_id
      WHERE i.id IN (${placeholders(ids.length)})`,
    ids,
  );
  return new Map(rows.map(row => [row.id, row]));
}

async function loadTemplates(
  db: DB,
  ids: string[],
): Promise<Map<string, TemplateRow>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await queryAll<TemplateRow>(
    db,
    `SELECT id, name, kind, content FROM md_templates WHERE id IN (${placeholders(ids.length)})`,
    ids,
  );
  return new Map(
    rows.filter(row => row.kind === 'skeleton').map(row => [row.id, row]),
  );
}

/** Resolve refs from a prompt against the DB and assemble the system prompt. */
export async function buildSystemFromPrompt(
  db: DB,
  systemPrompt: string,
  protocol: string | null,
  contexts: { label: string; content: string }[] = [],
): Promise<string | null> {
  const refs = uniqueRefsInOrder(systemPrompt);
  const cardIds = refs.filter(ref => ref.kind === 'card').map(ref => ref.id);
  const templateIds = refs
    .filter(ref => ref.kind === 'template')
    .map(ref => ref.id);

  const [cardById, templateById] = await Promise.all([
    loadCards(db, cardIds),
    loadTemplates(db, templateIds),
  ]);

  const related: RelatedItem[] = [];
  for (const ref of refs) {
    if (ref.kind === 'card') {
      const row = cardById.get(ref.id);
      if (row) {
        related.push({
          kind: 'card',
          categoryName: row.category_name,
          title: row.title,
          content: row.content_md,
        });
      }
    } else {
      const row = templateById.get(ref.id);
      if (row) {
        related.push({ kind: 'template', name: row.name, content: row.content });
      }
    }
  }

  return assembleSystem({
    scene: { system_prompt: systemPrompt },
    contexts,
    related,
    protocol,
  });
}

export type BuildSystemMode = 'session' | 'oneshot';

function protocolBlock(protocol: string | null): string | null {
  return protocol ? `## 输出要求\n${protocol}` : null;
}

/**
 * Built-in output constraints injected at runtime (never stored in the scene
 * prompt). Polish/summary return plain text; card/idea sessions also get the
 * card-body rules; the default chat gets only the shared reply protocol.
 */
export function outputRequirementsForRole(role: SceneRole | null): string | null {
  if (role === 'polish' || role === 'summary') {
    return null;
  }
  if (role === 'card' || role === 'idea') {
    return `${SESSION_PROTOCOL}\n\n${CARD_OUTPUT_RULES}`;
  }
  return SESSION_PROTOCOL;
}

/**
 * Collects the scene prompt/refs from the DB, resolves its "前置环境"
 * (`context_json`) against the runtime data, then assembles the system prompt.
 *
 * `mode='session'` appends the shared output constraints for the scene's role
 * (so default chat can also answer with question/cards envelopes). `mode='oneshot'`
 * (polish / summary) leaves them out and relies on the scene prompt to request
 * plain text.
 */
export async function buildSystem(
  db: DB,
  sceneId: string | null,
  runtime: RuntimeContext = {},
  mode: BuildSystemMode = 'session',
): Promise<string | null> {
  const scene = sceneId ? await getScene(db, sceneId) : null;
  const protocol =
    mode === 'session' ? outputRequirementsForRole(scene?.role ?? null) : null;
  if (!scene) {
    return protocolBlock(protocol);
  }
  const contexts = await resolveContextBlocks(
    db,
    scene.book_id,
    parseSceneContexts(scene.context_json),
    runtime,
  );
  return buildSystemFromPrompt(db, scene.system_prompt, protocol, contexts);
}
