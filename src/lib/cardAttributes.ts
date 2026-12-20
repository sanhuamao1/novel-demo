import { splitCardModule } from './cardModule';

/**
 * Derive a compact "index" view of a card from its Markdown body.
 *
 * A card's real attributes live inside `content_md` as `字段：值` lines
 * (see `db/skeletons/*.md`). Rather than storing a separate meta blob (which
 * would drift from the body), we parse the body on read. The derived attrs are
 * what `search_cards` / `list_cards` return — small enough to keep the agent's
 * workspace clean — while `read_card` still fetches the (optionally sectioned)
 * body only when the model actually needs it.
 */

/** Which fields matter per category; unknown categories fall back to the first
 * non-empty fields encountered. Keys are category `key` (see lib/keys.ts). */
export const CARD_INDEX_FIELDS: Record<string, string[]> = {
  character: ['角色类型', '性别', '身份', '核心关键词', '人格总结'],
  work: ['类型', '题材', '核心设定', '一句话简介'],
  place: ['类型', '所属', '概貌'],
  org: ['类型', '宗旨', '首领'],
  item: ['类型', '持有者', '作用'],
  world: ['规则', '基调', '核心冲突'],
  event: ['时间', '参与者', '结果'],
  outline_volume: ['卷名', '核心事件', '起止'],
  narrative_goal: ['主线目标', '推进阶段'],
  narrative_relation: ['关系网', '核心矛盾'],
  narrative_growth: ['成长轴', '阶段'],
  narrative_suspense: ['悬念', '揭示点'],
  narrative_world: ['世界线', '关键设定'],
  narrative_theme: ['主题', '表达'],
  outline_overall: ['核心矛盾', '主线'],
};

/** Per-attribute value cap for the index view (keeps search results light). */
export const ATTR_VALUE_MAX = 40;
/** How many fields an unknown/uncustomised category exposes in the index. */
export const FALLBACK_ATTR_COUNT = 6;

const HEADING = /^\s*#{1,6}\s+(.*)$/;

/** Split `label：value` at the first colon that is OUTSIDE parentheses. */
function splitLabelValue(rawLine: string): { label: string; value: string } | null {
  const line = rawLine.replace(/^\s*[-*]\s*/, '');
  let depth = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '（' || ch === '(') {
      depth += 1;
    } else if (ch === '）' || ch === ')') {
      depth = Math.max(0, depth - 1);
    } else if ((ch === '：' || ch === ':') && depth === 0) {
      return { label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() };
    }
  }
  return null;
}

/** Strip a trailing hint parenthesis from a label, e.g. `角色类型（单选…）`. */
function cleanLabel(label: string): string {
  return label
    .replace(/[（(][^）)]*[）)]\s*$/, '')
    .replace(/[ \t]+$/, '')
    .trim();
}

/** Is this value a real answer (not empty / placeholder / menu)? */
function isMeaningful(value: string): boolean {
  const v = value.trim();
  if (!v) {
    return false;
  }
  if (/\{\{[^}]*\}\}/.test(v)) {
    return false;
  }
  // A bare list of choices the model left unfilled, e.g. "主角 / 配角 / 反派".
  if (/[／/]/.test(v) && v.length > 12 && !/[，,。；]/.test(v)) {
    return false;
  }
  return true;
}

/** All `字段：值` pairs in the body, first non-empty value per label wins. */
export function parseCardFields(contentMd: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rawLine of (contentMd ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (HEADING.test(rawLine)) {
      continue;
    }
    const split = splitLabelValue(rawLine);
    if (!split) {
      continue;
    }
    const label = cleanLabel(split.label);
    const value = split.value;
    if (!label || !isMeaningful(value) || map.has(label)) {
      continue;
    }
    map.set(label, value);
  }
  return map;
}

function clip(value: string): string {
  const v = value.trim();
  return v.length > ATTR_VALUE_MAX ? `${v.slice(0, ATTR_VALUE_MAX)}…` : v;
}

/**
 * The index attributes shown in search/list results. Uses the category's
 * curated field list when known, else the first several real fields.
 */
export function extractAttributes(
  contentMd: string,
  categoryKey: string | null | undefined,
): Record<string, string> {
  const fields = parseCardFields(contentMd);
  const wanted = categoryKey ? CARD_INDEX_FIELDS[categoryKey] : undefined;
  const out: Record<string, string> = {};
  if (wanted && wanted.length > 0) {
    for (const label of wanted) {
      const value = fields.get(label);
      if (value) {
        out[label] = clip(value);
      }
    }
    return out;
  }
  let count = 0;
  for (const [label, value] of fields) {
    if (count >= FALLBACK_ATTR_COUNT) {
      break;
    }
    out[label] = clip(value);
    count += 1;
  }
  return out;
}

export type CardSection = { title: string; body: string };

/** Split the body into `## ` sections (H1/H2), keeping heading text. */
export function parseSections(contentMd: string): CardSection[] {
  const sections: CardSection[] = [];
  let current: CardSection | null = null;
  for (const rawLine of (contentMd ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const heading = HEADING.exec(rawLine);
    if (heading) {
      if (current) {
        sections.push(current);
      }
      current = { title: heading[1].trim(), body: '' };
      continue;
    }
    if (current) {
      current.body += `${rawLine}\n`;
    }
  }
  if (current) {
    sections.push(current);
  }
  return sections.map(section => ({ title: section.title, body: section.body.trimEnd() }));
}

/**
 * Return the requested sections' bodies, matched by heading substring (so
 * `"角色封面"` matches `"一、角色封面"`). Unmatched requests are reported so the
 * model can adjust instead of silently getting nothing.
 */
export function readSections(
  contentMd: string,
  wanted: string[],
): { sections: Record<string, string>; missing: string[] } {
  const all = parseSections(contentMd);
  const sections: Record<string, string> = {};
  const missing: string[] = [];
  for (const request of wanted) {
    const needle = request.trim();
    if (!needle) {
      continue;
    }
    const hit = all.find(section => section.title === needle)
      ?? all.find(section => section.title.includes(needle));
    if (hit) {
      sections[hit.title] = hit.body;
    } else {
      missing.push(request);
    }
  }
  return { sections, missing };
}

/** Section titles available on a card (so the model can ask precisely). */
export function sectionTitles(contentMd: string): string[] {
  return parseSections(contentMd).map(section => section.title);
}

/** Bounded excerpts from filled content, generated on read so they cannot go stale. */
export function cardPreview(contentMd: string, categoryKey?: string | null): string {
  const { template } = splitCardModule(contentMd);
  const attrs = extractAttributes(template, categoryKey);
  const lines = Object.entries(attrs).map(([key, value]) => `${key}：${value}`);
  const sections = parseSections(template);
  for (const section of sections) {
    const body = section.body.replace(/^\s*[-*]\s*/gm, '').trim();
    if (body && !lines.some(line => body.includes(line))) {
      lines.push(`${section.title}：${body.slice(0, 100)}`);
    }
    if (lines.join('\n').length >= 400) break;
  }
  if (!lines.length) lines.push(template.trim().slice(0, 300));
  return lines.join('\n').slice(0, 500);
}
