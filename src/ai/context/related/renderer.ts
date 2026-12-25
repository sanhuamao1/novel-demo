import type { DB } from '@op-engineering/op-sqlite';
import { createReadScope, scopeDescription, type ReadScope } from '../scope/readScope';
import { loadReadView, resolveScopedRefs } from '../scope/readView';
import { assemblePromptParts } from '../../prompts/assembler';
import {
  resolveContentRefs,
  type ContentRef,
  type ResolvedBlock,
  type RuntimeChapter,
} from '../../../lib/contentRefs';


/**
 * Fence Markdown with backticks at least one longer than the longest run inside
 * it, so content containing ``` code fences can't break out.
 */
function fenced(content: string): string {
  const longestRun = (content.match(/`+/g) ?? []).reduce(
    (max, run) => Math.max(max, run.length),
    0,
  );
  const fence = '`'.repeat(Math.max(3, longestRun + 1));
  return `${fence}\n${content.trim()}\n${fence}`;
}

export type SystemAssemblyInput = {
  /** Generation requirement (capability prompt + preset instruction). */
  prompt: string | null;
  /** Resolved associations, in order (chapter refs included here). */
  related?: ResolvedBlock[];
};

function renderBlocks(blocks: ResolvedBlock[]): string {
  return blocks
    .map(item => {
      const label = item.refId ? `${item.label} [卡片ID: ${item.refId}]` : item.label;
      return `### ${label}\n${fenced(item.content)}`;
    })
    .join('\n\n');
}

/**
 * Render resolved associations into the injectable `## 关联内容` /
 * `## 骨架模板` sections (cards/chapters vs templates). Each block is fenced so
 * its own `##` headings can't collide with the outer section headings. Returns
 * `null` when there is nothing to inject.
 *
 * Used both in the (frozen) system prompt and in per-turn `@` associations.
 */
export function renderRelated(blocks: ResolvedBlock[]): string | null {
  const related = blocks.filter(item => item.content.trim());
  const contentBlocks = related.filter(item => item.kind !== 'template');
  const templateBlocks = related.filter(item => item.kind === 'template');

  const parts: string[] = [];
  if (contentBlocks.length > 0) {
    parts.push(`## 关联内容\n\n${renderBlocks(contentBlocks)}`);
  }
  if (templateBlocks.length > 0) {
    parts.push(`## 骨架模板\n\n${renderBlocks(templateBlocks)}`);
  }
  return parts.length > 0 ? parts.join('\n\n') : null;
}

/**
 * Pure assembly: body (prompt) → `## 关联内容` (cards / chapters, fenced) →
 * `## 骨架模板` (templates, fenced). Returns `null` when there is nothing to
 * inject.
 */
export function assembleSystem(input: SystemAssemblyInput): string | null {
  const relatedBlock = renderRelated(input.related ?? []);
  return assemblePromptParts([
    { content: input.prompt },
    { content: relatedBlock },
  ]);
}

export type BuildSystemArgs = {
  scope?: ReadScope;
  bookId: string | null;
  prompt: string | null;
  refs: ContentRef[];
  runtime?: { chapter?: RuntimeChapter | null };
};

/**
 * Resolve associations against the DB / runtime chapter, then assemble the
 * system prompt. Missing sources are skipped (see `resolveContentRefs`).
 */
export async function buildSystem(db: DB, args: BuildSystemArgs): Promise<string | null> {
  const scope = args.scope ?? createReadScope({ bookId: args.bookId }, args.refs);
  const refs = args.refs.filter(ref => !(ref.kind === 'chapter' && ref.id === 'current'));
  const related = refs.length
    ? await resolveScopedRefs(db, scope, refs, await loadReadView(db, scope))
    : [];
  const runtime = await resolveContentRefs(db, args.bookId,
    args.refs.filter(ref => ref.kind === 'chapter' && ref.id === 'current'), args.runtime ?? {});
  return assembleSystem({
    prompt: [args.prompt, args.scope ? scopeDescription(scope) : null].filter(Boolean).join('\n\n'),
    related: [...related, ...runtime],
  });
}
