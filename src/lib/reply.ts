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

function sliceObject(text: string): string | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  return text.slice(start, end + 1);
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

/** Parse JSON that may be wrapped in a fence or surrounded by noise. */
function parseLoose(text: string): unknown {
  const body = stripFence(text);
  let data = tryParse(body);
  if (data === undefined) {
    data = tryParse(repairJsonQuotes(body));
  }
  if (data === undefined) {
    const sliced = sliceObject(body);
    if (sliced) {
      data = tryParse(sliced) ?? tryParse(repairJsonQuotes(sliced));
    }
  }
  return data;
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
