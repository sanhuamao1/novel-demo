import { splitCardModule } from './cardModule';

/**
 * 从 Markdown 正文提取简短的卡片索引。
 *
 * 属性以“字段：值”的形式保存在 `content_md` 中，读取时从正文解析，
 * 避免单独存储后与正文不一致。字段格式见 `db/skeletons/*.md`。
 * `search_cards` 和 `list_cards` 返回简短属性供检索使用，
 * `read_card` 按需读取完整正文或指定小节。
 */

/** 各分类在检索预览中优先展示的正文字段，键为分类 key（见 lib/keys.ts）。
 * 未配置的分类取正文中最先出现的若干非空字段。 */
export const CARD_INDEX_FIELDS: Record<string, string[]> = {
  character: ['故事角色', '身份与背景', '人格总结', '核心价值观', '角色类型', '身份', '性别', '核心关键词'],
  work: ['核心类型', '核心题材 / 元素', '故事基调', '核心冲突', '类型', '题材', '核心设定', '一句话简介'],
  place: ['地理位置', '规模与用途', '核心特色', '类型', '所属', '概貌'],
  org: ['性质与规模', '核心理念与目标', '组织结构与运作', '类型', '宗旨', '首领'],
  item: ['外观与特征', '用途与能力', '使用条件与限制', '类型', '持有者', '作用'],
  world: ['时空背景', '核心独特设定', '基础规则', '规则', '基调', '核心冲突'],
  event: ['触发条件', '行动与因果经过', '实际或计划结果', '时间', '参与者', '结果'],
  outline_volume: ['在全书中的作用', '本篇目标与核心冲突', '起始局势与承接', '卷名', '核心事件', '起止'],
  narrative_goal: ['当前目标', '核心阻力与限制', '预期推进方向', '主线目标', '推进阶段'],
  narrative_relation: ['双方当前立场', '核心矛盾', '预期关系方向', '关系网'],
  narrative_growth: ['起点认知与行为', '核心缺陷或执念', '预期状态方向', '成长轴', '阶段'],
  narrative_suspense: ['核心谜团', '起点信息差', '预期揭示方向', '悬念', '揭示点'],
  narrative_world: ['初始格局', '当前矛盾', '预期格局方向', '世界线', '关键设定'],
  narrative_theme: ['核心命题', '争议焦点', '预期回应方向', '主题', '表达'],
  outline_overall: ['核心问题', '全书冲突与驱动力', '全书关键转折', '核心矛盾', '主线'],
};

/** 索引中单个字段值的最大长度，控制检索结果大小。 */
export const ATTR_VALUE_MAX = 40;
/** 未配置分类的索引最多提取的字段数。 */
export const FALLBACK_ATTR_COUNT = 6;

const HEADING = /^\s*#{1,6}\s+(.*)$/;

/** 在括号外的第一个冒号处拆分字段名和值。 */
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

/** 去掉字段名末尾的括号提示，例如“角色类型（单选…）”。 */
function cleanLabel(label: string): string {
  return label
    .replace(/[（(][^）)]*[）)]\s*$/, '')
    .replace(/[ \t]+$/, '')
    .trim();
}

/** 判断字段值是否有实际内容，过滤空值、占位符和未选择的选项。 */
function isMeaningful(value: string): boolean {
  const v = value.trim();
  if (!v) {
    return false;
  }
  if (/\{\{[^}]*\}\}/.test(v)) {
    return false;
  }
  // 过滤模型原样保留的候选列表，例如“主角 / 配角 / 反派”。
  if (/[／/]/.test(v) && v.length > 12 && !/[，,。；]/.test(v)) {
    return false;
  }
  return true;
}

/** 解析正文中的“字段：值”，同名字段保留第一个非空值。 */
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
 * 提取检索和列表结果中的索引属性。
 * 已配置的分类按字段名单提取，其余分类取前几个有效字段。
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

/** 按 Markdown 标题拆分正文，保留标题文字。 */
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
 * 返回请求的小节正文，优先精确匹配标题，再按标题子串匹配。
 * 例如“角色封面”可匹配“一、角色封面”。未匹配的标题一并返回。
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

/** 获取卡片的小节标题，便于按需读取。 */
export function sectionTitles(contentMd: string): string[] {
  return parseSections(contentMd).map(section => section.title);
}

/** 读取时从已填写的正文生成限长摘要，避免缓存过期。 */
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
