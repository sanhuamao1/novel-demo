/**
 * Question reply shape + helpers.
 *
 * A "question" is the model asking the user to pick from options (produced via
 * the `ask_question` terminal tool). This module holds the type, argument
 * normalization, and the selection → next-user-message formatting.
 */

export type ReplyOption = {
  id?: string;
  label: string;
  desc?: string;
  recommended?: boolean;
};

export type ReplyQuestion = {
  topic: string;
  question: string;
  /** Default false. */
  multiple: boolean;
  /** Default true. When false, a "换一组" affordance is shown. */
  allowCustom: boolean;
  options: ReplyOption[];
};

export type AnswerPayload = { labels: string[]; custom?: string; skipped?: boolean };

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

/** Normalize raw `ask_question` tool arguments into a `ReplyQuestion`. */
export function normalizeQuestion(obj: Record<string, unknown>): ReplyQuestion {
  const rawOptions = Array.isArray(obj.options) ? obj.options : [];
  const options = rawOptions
    .map(normalizeOption)
    .filter((option): option is ReplyOption => option !== null);
  return {
    topic: asString(obj.topic).trim() || '问题',
    question:
      asString(obj.question).trim() || asString(obj.prompt).trim() || '请选择',
    multiple: obj.multiple === true,
    allowCustom: obj.allowCustom !== false,
    options,
  };
}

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
