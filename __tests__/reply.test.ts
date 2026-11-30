/**
 * @format
 */

import {
  formatAnswer,
  isBrokenReply,
  parseReply,
  questionAnswered,
  type ReplyQuestion,
} from '../src/lib/reply';

describe('parseReply', () => {
  it('treats plain text as a text reply', () => {
    expect(parseReply('你好，这是一段普通回答。')).toEqual({
      type: 'text',
      content: '你好，这是一段普通回答。',
    });
  });

  it('extracts text from a text envelope', () => {
    expect(parseReply(JSON.stringify({ type: 'text', content: '正文' }))).toEqual({
      type: 'text',
      content: '正文',
    });
  });

  it('parses a cards envelope', () => {
    const reply = parseReply(
      JSON.stringify({
        type: 'cards',
        items: [{ categoryName: '人物', title: '苏晚', contentMd: '## 概览\n剑客' }],
      }),
    );
    expect(reply).toEqual({
      type: 'cards',
      items: [{ categoryName: '人物', title: '苏晚', contentMd: '## 概览\n剑客' }],
    });
  });

  it('parses a fenced / noisy cards payload', () => {
    const reply = parseReply('结果：```json\n{"type":"cards","items":[{"title":"甲","contentMd":"正文"}]}\n```');
    expect(reply.type).toBe('cards');
    if (reply.type === 'cards') {
      expect(reply.items[0].title).toBe('甲');
    }
  });

  it('falls back to text when a cards envelope has no items', () => {
    expect(parseReply(JSON.stringify({ type: 'cards', items: [] }))).toEqual({
      type: 'text',
      content: '',
    });
  });

  it('parses a question envelope with defaults', () => {
    const reply = parseReply(
      JSON.stringify({
        type: 'question',
        topic: '基调',
        question: '更偏哪种？',
        options: [{ label: '热血', recommended: true }, { label: '黑暗' }],
      }),
    );
    expect(reply).toEqual({
      type: 'question',
      topic: '基调',
      question: '更偏哪种？',
      multiple: false,
      allowCustom: true,
      options: [{ label: '热血', recommended: true }, { label: '黑暗' }],
    });
  });

  it('keeps allowCustom=false and multiple=true', () => {
    const reply = parseReply(
      JSON.stringify({
        type: 'question',
        topic: '主角',
        question: '选哪些特质？',
        multiple: true,
        allowCustom: false,
        options: [{ label: '腹黑' }, { label: '成长型' }],
      }),
    );
    expect(reply.type).toBe('question');
    if (reply.type === 'question') {
      expect(reply.multiple).toBe(true);
      expect(reply.allowCustom).toBe(false);
      expect(reply.options).toHaveLength(2);
    }
  });

  it('infers the type when `type` is missing', () => {
    expect(parseReply(JSON.stringify({ items: [{ title: '甲', contentMd: '正文' }] })).type).toBe(
      'cards',
    );
    expect(parseReply(JSON.stringify({ options: [{ label: 'A' }], question: '?' })).type).toBe(
      'question',
    );
  });

  it('parses a question whose option text has unescaped inner quotes', () => {
    // Real sample: the model wrote raw `"异类"` / `"凶手"` inside string values.
    const raw =
      '{"type":"question","topic":"核心冲突","question":"推动故事发展的核心冲突是什么？","multiple":false,"allowCustom":true,"options":[' +
      '{"label":"内部腐败揭露","desc":"警局或媒体内部存在保护伞，两人发现真相后成为体制内的"异类"，被排挤打压"},' +
      '{"label":"身份反转","desc":"随着调查深入，发现"凶手"或关键嫌疑人竟是对方身边最亲近的人，信任崩塌又重建"}]}';
    const reply = parseReply(raw);
    expect(reply.type).toBe('question');
    if (reply.type === 'question') {
      expect(reply.options).toHaveLength(2);
      expect(reply.options[0].desc).toContain('"异类"');
      expect(reply.options[1].desc).toContain('"凶手"');
    }
  });

  it('still parses clean JSON unchanged', () => {
    const reply = parseReply(
      JSON.stringify({ type: 'question', topic: 't', question: 'q', options: [{ label: 'a' }] }),
    );
    expect(reply.type).toBe('question');
  });

  it('falls back to text for invalid or unknown JSON', () => {
    expect(parseReply('{ not json')).toEqual({ type: 'text', content: '{ not json' });
    expect(parseReply(JSON.stringify({ type: 'weird' }))).toEqual({
      type: 'text',
      content: '{"type":"weird"}',
    });
  });

  it('returns empty text for empty input', () => {
    expect(parseReply('')).toEqual({ type: 'text', content: '' });
    expect(parseReply('   ')).toEqual({ type: 'text', content: '' });
  });
});

describe('formatAnswer', () => {
  const question: ReplyQuestion = {
    type: 'question',
    topic: '基调',
    question: '?',
    multiple: false,
    allowCustom: true,
    options: [],
  };

  it('formats a single choice', () => {
    expect(formatAnswer(question, { labels: ['热血'] })).toBe('基调：热血');
  });

  it('formats multiple choices', () => {
    expect(formatAnswer(question, { labels: ['腹黑', '成长型'] })).toBe('基调：腹黑、成长型');
  });

  it('appends a custom answer', () => {
    expect(formatAnswer(question, { labels: [], custom: '半甜半虐' })).toBe('基调：半甜半虐');
  });

  it('formats a skipped answer', () => {
    expect(formatAnswer(question, { labels: [], skipped: true })).toBe('这个先不定，由你替我决定');
  });
});

describe('isBrokenReply', () => {
  it('flags a truncated question envelope', () => {
    expect(
      isBrokenReply('{"type":"question","topic":"目标读者","question":"这本书主要面向'),
    ).toBe(true);
  });

  it('flags a truncated cards envelope', () => {
    expect(isBrokenReply('{"type":"cards","items":[{"title":"甲",')).toBe(true);
  });

  it('does not flag a complete question or cards reply', () => {
    expect(
      isBrokenReply(JSON.stringify({ type: 'question', topic: 'a', question: 'b', options: [] })),
    ).toBe(false);
    expect(
      isBrokenReply(JSON.stringify({ type: 'cards', items: [{ title: 'x', contentMd: 'y' }] })),
    ).toBe(false);
  });

  it('does not flag plain text', () => {
    expect(isBrokenReply('你好，这是普通回答。')).toBe(false);
  });
});

describe('questionAnswered', () => {
  it('is answered when a later user message exists', () => {
    const messages = [
      { role: 'user' },
      { role: 'assistant' },
      { role: 'user' },
    ];
    expect(questionAnswered(messages, 1)).toBe(true);
  });

  it('is unanswered when the question is the latest message', () => {
    const messages = [{ role: 'user' }, { role: 'assistant' }];
    expect(questionAnswered(messages, 1)).toBe(false);
  });
});
