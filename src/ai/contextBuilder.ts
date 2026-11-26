import type { DB } from '@op-engineering/op-sqlite';
import { getScene } from '../db/repos/scenes';
import { queryAll } from '../db/sql';
import type { SceneRow } from '../db/types';
import { findRefs } from '../lib/refs';
import { parseRelations, serializeRelations } from '../lib/relations';

export type SceneType = SceneRow['type'];

export const CARD_FORMAT_CONSTRAINT = [
  '## 输出要求',
  '只输出一个 JSON 对象，不要任何解释、Markdown 代码块标记或额外文字。结构：',
  '{"items":[{"categoryId":"<分类 builtin_key 或 id>","title":"<标题>","contentMd":"<Markdown 正文>"}]}',
  '可返回一张或多张卡片；每张卡片的正文严格遵循对应分类在「## 模板」中给出的结构。',
].join('\n');

export type SceneSystemInput = {
  scene: {
    system_prompt: string;
    output_kind: 'text' | 'cards';
    type: SceneType;
  } | null;
  skeletons: string[];
  cards: {
    categoryName: string;
    title: string;
    content: string;
    relations: string[];
  }[];
};

function inlineRefToName(md: string): string {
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

/** Pure prompt assembly; `scene = null` means the default (system-less) chat. */
export function assembleSystem(input: SceneSystemInput): string | null {
  const { scene, skeletons, cards } = input;
  if (!scene) {
    return null;
  }
  const prompt = scene.system_prompt.trim();
  if (scene.type === 'menu') {
    return prompt || null;
  }

  const parts: string[] = [];
  if (prompt) {
    parts.push(prompt);
  }

  const skeletonBody = skeletons
    .map(item => item.trim())
    .filter(item => item.length > 0)
    .join('\n\n');
  if (skeletonBody) {
    parts.push(`## 模板\n\`\`\`\n${skeletonBody}\n\`\`\``);
  }

  if (cards.length > 0) {
    const groups = new Map<
      string,
      { cards: SceneSystemInput['cards']; relations: string[] }
    >();
    for (const card of cards) {
      let group = groups.get(card.categoryName);
      if (!group) {
        group = { cards: [], relations: [] };
        groups.set(card.categoryName, group);
      }
      group.cards.push(card);
      for (const relation of card.relations) {
        if (!group.relations.includes(relation)) {
          group.relations.push(relation);
        }
      }
    }

    const contextParts: string[] = [];
    for (const [name, group] of groups) {
      const lines: string[] = [`## ${name}`];
      for (const card of group.cards) {
        lines.push(`### ${card.title}`);
        const content = card.content.trim();
        if (content) {
          lines.push(content);
        }
      }
      if (group.relations.length > 0) {
        lines.push(`### ${name} · 关系`);
        lines.push(group.relations.join('\n'));
      }
      contextParts.push(lines.join('\n'));
    }

    if (contextParts.length > 0) {
      parts.push(`## 上下文\n${contextParts.join('\n\n')}`);
    }
  }

  if (scene.output_kind === 'cards') {
    parts.push(CARD_FORMAT_CONSTRAINT);
  }

  return parts.join('\n\n');
}

type CardRow = {
  category_name: string;
  relations_text: string;
  title: string;
  content_md: string;
};

/** Collects scene templates/cards from the DB, then assembles the system prompt. */
export async function buildSystem(db: DB, sceneId: string | null): Promise<string | null> {
  if (!sceneId) {
    return null;
  }
  const scene = await getScene(db, sceneId);
  if (!scene) {
    return null;
  }

  const sceneInput = {
    system_prompt: scene.system_prompt,
    output_kind: scene.output_kind,
    type: scene.type,
  };

  if (scene.type === 'menu') {
    return assembleSystem({ scene: sceneInput, skeletons: [], cards: [] });
  }

  const skeletonRows = await queryAll<{ content: string }>(
    db,
    `SELECT t.content AS content
       FROM scene_templates st
       JOIN md_templates t ON t.id = st.template_id
      WHERE st.scene_id = ?
      ORDER BY st.sort ASC, t.sort ASC`,
    [sceneId],
  );
  const skeletons = skeletonRows.map(row => row.content).filter(content => content.trim());

  const cardRows = await queryAll<CardRow>(
    db,
    `SELECT c.name AS category_name, c.relations_text AS relations_text,
            i.title AS title, i.content_md AS content_md
       FROM scene_cards sc
       JOIN lore_items i ON i.id = sc.item_id
       JOIN lore_categories c ON c.id = i.category_id
      WHERE sc.scene_id = ?
      ORDER BY c.sort ASC, c.created_at ASC, i.sort ASC, i.created_at ASC`,
    [sceneId],
  );

  const categoryInfo = new Map<string, { titles: Set<string>; relationsText: string }>();
  for (const row of cardRows) {
    let info = categoryInfo.get(row.category_name);
    if (!info) {
      info = { titles: new Set<string>(), relationsText: row.relations_text };
      categoryInfo.set(row.category_name, info);
    }
    info.titles.add(row.title);
  }

  const relationsByCategory = new Map<string, string[]>();
  for (const [name, info] of categoryInfo) {
    relationsByCategory.set(name, selectRelations(info.relationsText, info.titles));
  }

  const cards = cardRows.map(row => ({
    categoryName: row.category_name,
    title: row.title,
    content: inlineRefToName(row.content_md),
    relations: relationsByCategory.get(row.category_name) ?? [],
  }));

  return assembleSystem({ scene: sceneInput, skeletons, cards });
}

export { inlineRefToName };
