import type { DB } from '@op-engineering/op-sqlite';
import {
  CARD_OUTPUT_RULES,
  MODE_AUTO,
  MODE_CARDS,
  MODE_CARDS_QUESTION,
  MODE_TEXT,
  REPLY_SCHEMA,
} from '../db/prompts';
import type { CapabilityOutput } from '../lib/capabilities';
import { OUTPUT } from '../lib/keys';
import {
  resolveContentRefs,
  type ContentRef,
  type ResolvedBlock,
  type RuntimeChapter,
} from '../lib/contentRefs';
import { findRefs } from '../lib/refs';

/** Replace every `[[c:..]]` / `[[t:..]]` with its embedded display name. */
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
  /** Output-protocol block (by capability output type). */
  protocol?: string | null;
};

function renderBlocks(blocks: ResolvedBlock[]): string {
  return blocks
    .map(item => {
      const label = item.refId ? `${item.label} [卡片ID: ${item.refId}]` : item.label;
      return `### ${label}\n${fenced(inlineRefToName(item.content))}`;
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
 * Pure assembly:
 *   body → `## 关联内容` (cards / chapters, fenced) → `## 骨架模板`
 *   (templates, fenced) → `## 输出要求`.
 * Returns `null` when there is nothing to inject.
 */
export function assembleSystem(input: SystemAssemblyInput): string | null {
  const parts: string[] = [];
  const body = input.prompt ? inlineRefToName(input.prompt).trim() : '';
  if (body) {
    parts.push(body);
  }

  const relatedBlock = renderRelated(input.related ?? []);
  if (relatedBlock) {
    parts.push(relatedBlock);
  }

  if (input.protocol && input.protocol.trim()) {
    parts.push(`## 输出要求\n${input.protocol.trim()}`);
  }

  return parts.length > 0 ? parts.join('\n\n') : null;
}

/**
 * Output-protocol text for a capability's output mode. All structured modes
 * share `REPLY_SCHEMA`; they differ only in the routing/forcing instruction.
 *   - text          → plain text only (polish / summary)
 *   - cards         → must emit one cards JSON (generators / idea)
 *   - cards_question → must emit cards, may ask one question when the direction
 *                     is genuinely missing (导向 stages)
 *   - auto          → route text / question / cards by need (chat / presets)
 */
export function protocolForOutput(output: CapabilityOutput): string | null {
  if (output === OUTPUT.text) {
    return MODE_TEXT;
  }
  const shared = `${REPLY_SCHEMA}\n\n${CARD_OUTPUT_RULES}`;
  if (output === OUTPUT.cards) {
    return `${shared}\n\n${MODE_CARDS}`;
  }
  if (output === OUTPUT.cards_question) {
    return `${shared}\n\n${MODE_CARDS_QUESTION}`;
  }
  return `${shared}\n\n${MODE_AUTO}`;
}

export type BuildSystemArgs = {
  bookId: string | null;
  prompt: string | null;
  refs: ContentRef[];
  protocol: string | null;
  runtime?: { chapter?: RuntimeChapter | null };
};

/**
 * Resolve associations against the DB / runtime chapter, then assemble the
 * system prompt. Missing sources are skipped (see `resolveContentRefs`).
 */
export async function buildSystem(db: DB, args: BuildSystemArgs): Promise<string | null> {
  const related = await resolveContentRefs(db, args.bookId, args.refs, args.runtime ?? {});
  return assembleSystem({
    prompt: args.prompt,
    related,
    protocol: args.protocol,
  });
}
