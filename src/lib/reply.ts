/**
 * Unified AI reply protocol.
 *
 * Every structured assistant reply is one JSON object with a `type`:
 *   - `text`     → `{ type: 'text', content: string }`
 *   - `cards`    → `{ type: 'cards', items: [{ categoryName, title, contentMd }] }`
 *   - `question` → `{ type: 'question', topic, question, options: [...] }`
 *
 * Plain text (no JSON) is also accepted and treated as `text`. This is the
 * single parser used by both the AI Tab and the book-idea flow; the JSON schema
 * lives here as code (not a user-editable template) so it can't be broken.
 */

import { parseCardsPayload, type ParsedCard } from './cards';

export type ReplyType = 'text' | 'cards' | 'question';

export type ReplyOption = {
  id?: string;
  label: string;
  desc?: string;
  recommended?: boolean;
};

export type ReplyQuestion = {
  type: 'question';
  topic: string;
  question: string;
  /** Default false. */
  multiple: boolean;
  /** Default true. When false, a "换一组" affordance is shown. */
  allowCustom: boolean;
  options: ReplyOption[];
};

export type ReplyCards = { type: 'cards'; items: ParsedCard[] };
export type ReplyText = { type: 'text'; content: string };
export type Reply = ReplyText | ReplyCards | ReplyQuestion;

function stripFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```[a-zA-Z]*\s*\r?\n([\s\S]*?)\r?\n?```$/);
  return fenced ? fenced[1].trim() : trimmed;
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Extract every *complete* top-level `{...}` object in `text`, using brace
 * matching that is aware of JSON strings and escapes. A truncated object (never
 * closed) is dropped, so a half-streamed second object can't swallow the first.
 */
function extractJsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) {
        start = i;
      }
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          out.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return out;
}

/** If text contains a closed `</think>` tag, keep only what follows the last one. */
function afterThinkTag(text: string): string {
  const closeRe = /<\/think(?:ing)?>/gi;
  let last = -1;
  let match: RegExpExecArray | null;
  while ((match = closeRe.exec(text)) !== null) {
    last = match.index + match[0].length;
  }
  return last === -1 ? text : text.slice(last);
}

/** Remove `<think>…</think>` blocks (used before parsing JSON). */
function stripThinking(raw: string): string {
  const withoutBlocks = raw.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, ' ');
  return afterThinkTag(withoutBlocks).trim();
}

/** Earliest index where JSON looks like it starts (`{"` or a code fence), else -1. */
function findFirstJsonStart(text: string): number {
  const brace = /\{\s*"/.exec(text);
  const fence = /```/.exec(text);
  if (brace && fence) {
    return Math.min(brace.index, fence.index);
  }
  if (brace) {
    return brace.index;
  }
  if (fence) {
    return fence.index;
  }
  return -1;
}

function looksLikeReply(obj: Record<string, unknown>): boolean {
  const type = typeof obj.type === 'string' ? obj.type : '';
  return (
    type === 'text' ||
    type === 'cards' ||
    type === 'question' ||
    Array.isArray(obj.items) ||
    Array.isArray(obj.options)
  );
}

/**
 * Escape bare double quotes that appear *inside* JSON string values (e.g. the
 * model writes 「成为体制内的"异类"」 with raw `"`). Valid JSON is passed through
 * unchanged. A `"` at string depth is a closing quote only when the next
 * non-space char is a structural character (`:`, `,`, `}`, `]`); otherwise it is
 * an unescaped quote inside the value and gets a backslash.
 */
function repairJsonQuotes(text: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (!inString) {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
      continue;
    }
    // inside a string
    if (ch === '\\') {
      out += ch + (text[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && (text[j] === ' ' || text[j] === '\t' || text[j] === '\n' || text[j] === '\r')) {
        j += 1;
      }
      const next = text[j];
      if (next === ':' || next === ',' || next === '}' || next === ']' || next === undefined) {
        inString = false;
        out += ch;
      } else {
        out += '\\"';
      }
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Parse JSON that may be wrapped in a fence, prefixed with reasoning text (and
 * `<think>` tags), or contain several concatenated objects. When multiple valid
 * objects exist, the *last* reply-shaped one wins (draft → final), while a
 * truncated trailing object is ignored.
 */
function parseLoose(text: string): unknown {
  const body = stripThinking(stripFence(text));
  const direct = tryParse(body);
  if (direct !== undefined) {
    return direct;
  }
  // Single object with unescaped inner quotes (whole-body repair).
  const repaired = tryParse(repairJsonQuotes(body));
  if (repaired !== undefined) {
    return repaired;
  }
  const candidates = extractJsonObjects(body);
  let fallback: unknown;
  let lastReply: unknown;
  for (const candidate of candidates) {
    const parsed = tryParse(candidate) ?? tryParse(repairJsonQuotes(candidate));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      fallback = parsed;
      if (looksLikeReply(parsed as Record<string, unknown>)) {
        lastReply = parsed;
      }
    }
  }
  return lastReply ?? fallback;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalizeOption(entry: unknown): ReplyOption | null {
  if (!entry || typeof entry !== 'object') {
    const label = asString(entry).trim();
    return label ? { label } : null;
  }
  const source = entry as Record<string, unknown>;
  const label = asString(source.label ?? source.title ?? source.text).trim();
  if (!label) {
    return null;
  }
  const option: ReplyOption = { label };
  if (typeof source.id === 'string' && source.id.trim()) {
    option.id = source.id.trim();
  }
  const desc = asString(source.desc ?? source.description).trim();
  if (desc) {
    option.desc = desc;
  }
  if (source.recommended === true) {
    option.recommended = true;
  }
  return option;
}

function normalizeQuestion(obj: Record<string, unknown>): ReplyQuestion {
  const rawOptions = Array.isArray(obj.options) ? obj.options : [];
  const options = rawOptions
    .map(normalizeOption)
    .filter((option): option is ReplyOption => option !== null);
  return {
    type: 'question',
    topic: asString(obj.topic).trim() || '问题',
    question:
      asString(obj.question).trim() || asString(obj.prompt).trim() || '请选择',
    multiple: obj.multiple === true,
    allowCustom: obj.allowCustom !== false,
    options,
  };
}

function normalizeCards(obj: Record<string, unknown>): ReplyCards | null {
  const parsed = parseCardsPayload(JSON.stringify(obj));
  if (parsed.ok && parsed.cards.length > 0) {
    return { type: 'cards', items: parsed.cards };
  }
  return null;
}

/** Parse a raw assistant reply into the unified envelope. */
export function parseReply(raw: string): Reply {
  const text = (raw ?? '').trim();
  if (!text) {
    return { type: 'text', content: '' };
  }
  const data = parseLoose(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { type: 'text', content: text };
  }
  const obj = data as Record<string, unknown>;
  const type = asString(obj.type);

  if (type === 'text') {
    return { type: 'text', content: asString(obj.content ?? obj.text).trim() };
  }
  if (type === 'cards' || (!type && Array.isArray(obj.items))) {
    return normalizeCards(obj) ?? { type: 'text', content: '' };
  }
  if (type === 'question' || (!type && Array.isArray(obj.options))) {
    return normalizeQuestion(obj);
  }
  return { type: 'text', content: text };
}

/**
 * Reasoning text the model emitted before its structured reply: any
 * `<think>…</think>` bodies plus the leading prose that precedes the first JSON
 * object. Shown to the user (collapsible), never fed back as card content.
 */
export function extractThinking(raw: string): string {
  const text = raw ?? '';
  const parts: string[] = [];
  const tagRe = /<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(text)) !== null) {
    const body = match[1].trim();
    if (body) {
      parts.push(body);
    }
  }
  const jsonStart = findFirstJsonStart(text);
  if (jsonStart > 0) {
    let pre = text.slice(0, jsonStart);
    pre = pre.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, ' ');
    pre = afterThinkTag(pre).replace(/<\/?think(?:ing)?>/gi, ' ');
    const trimmed = pre.trim();
    if (trimmed) {
      parts.push(trimmed);
    }
  }
  return parts.join('\n\n').trim();
}

/** Parse a reply while also returning any reasoning text that preceded it. */
export function parseReplyWithMeta(raw: string): { reply: Reply; thinking: string } {
  return { reply: parseReply(raw), thinking: extractThinking(raw ?? '') };
}

/**
 * Split a still-streaming buffer into the reasoning text shown so far and
 * whether a structured JSON reply has begun. Once `jsonStarted` is true the UI
 * hides the raw JSON and switches to a loading indicator.
 */
export function splitStreamingContent(raw: string): {
  thinking: string;
  jsonStarted: boolean;
} {
  const text = raw ?? '';
  const index = findFirstJsonStart(text);
  const pre = index === -1 ? text : text.slice(0, index);
  // Keep the reasoning text, only drop the tag markers themselves.
  const thinking = pre.replace(/<\/?think(?:ing)?>/gi, '').trim();
  return { thinking, jsonStarted: index !== -1 };
}

/**
 * True when raw looks like a JSON/``` envelope but does not parse into a valid
 * reply (i.e. it was truncated mid-stream). Such assistant messages must not be
 * fed back into the model's history — they poison continuation and cause the
 * model to keep emitting broken JSON.
 */
export function isBrokenReply(raw: string): boolean {
  const text = (raw ?? '').trim();
  if (!text.startsWith('{') && !text.startsWith('```')) {
    return false;
  }
  const reply = parseReply(text);
  return reply.type === 'text' && (reply.content.trim() === text || reply.content.trim() === '');
}

export type AnswerPayload = { labels: string[]; custom?: string; skipped?: boolean };

/** Turn a question selection into the next user message. */
export function formatAnswer(question: ReplyQuestion, payload: AnswerPayload): string {
  if (payload.skipped) {
    return '这个先不定，由你替我决定';
  }
  const parts = payload.labels.map(label => label.trim()).filter(Boolean);
  const custom = payload.custom?.trim();
  if (custom) {
    parts.push(custom);
  }
  return `${question.topic}：${parts.join('、')}`;
}

/** True when a later user message exists after the message at `index`. */
export function questionAnswered(
  messages: { role: string }[],
  index: number,
): boolean {
  for (let i = index + 1; i < messages.length; i += 1) {
    if (messages[i].role === 'user') {
      return true;
    }
  }
  return false;
}
