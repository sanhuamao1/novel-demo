/**
 * @format
 */

import {
  canonicalReply,
  extractThinking,
  formatAnswer,
  isBrokenReply,
  parseReply,
  parseReplyWithMeta,
  questionAnswered,
  splitStreamingContent,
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

  it('parses a bare cards array (model dropped the envelope)', () => {
    const reply = parseReply(
      JSON.stringify([
        { categoryName: '作品', title: '作品甲', contentMd: '正文' },
        { categoryName: '人物', title: '角色乙', contentMd: '正文' },
      ]),
    );
    expect(reply.type).toBe('cards');
    if (reply.type === 'cards') {
      expect(reply.items.map(card => card.title)).toEqual(['作品甲', '角色乙']);
    }
  });

  it('parses a fenced bare cards array', () => {
    const reply = parseReply('```json\n[{"title":"甲","contentMd":"正文"}]\n```');
    expect(reply.type).toBe('cards');
    if (reply.type === 'cards') {
      expect(reply.items[0].title).toBe('甲');
    }
  });

  it('falls back to text for a non-card array', () => {
    const raw = JSON.stringify([{ label: 'A' }, { label: 'B' }]);
    expect(parseReply(raw)).toEqual({ type: 'text', content: raw });
  });

  it('returns empty text for empty input', () => {
    expect(parseReply('')).toEqual({ type: 'text', content: '' });
    expect(parseReply('   ')).toEqual({ type: 'text', content: '' });
  });

  it('recovers cards after a closing </think> marker', () => {
    const raw =
      '分析一下这本书的卖点……\n</think>\n' +
      JSON.stringify({ type: 'cards', items: [{ title: '作品企划', contentMd: '正文' }] });
    const reply = parseReply(raw);
    expect(reply.type).toBe('cards');
  });

  it('picks the last complete object when several are concatenated (truncated tail)', () => {
    const first = JSON.stringify({
      type: 'cards',
      items: [{ title: '第一版', contentMd: 'A' }],
    });
    const secondTruncated = '{"type":"cards","items":[{"title":"第二版","contentMd":"B';
    const raw = `一些思考文字。\n${first}\n${secondTruncated}`;
    const reply = parseReply(raw);
    expect(reply.type).toBe('cards');
    if (reply.type === 'cards') {
      expect(reply.items[0].title).toBe('第一版');
    }
  });

  it('picks the last complete reply object when both are valid', () => {
    const first = JSON.stringify({ type: 'cards', items: [{ title: '草稿', contentMd: 'A' }] });
    const second = JSON.stringify({ type: 'cards', items: [{ title: '终稿', contentMd: 'B' }] });
    const reply = parseReply(`${first}\n${second}`);
    expect(reply.type).toBe('cards');
    if (reply.type === 'cards') {
      expect(reply.items[0].title).toBe('终稿');
    }
  });

  it('parses a question that follows reasoning prose', () => {
    const raw =
      '让我先确认核心冲突。\n' +
      JSON.stringify({
        type: 'question',
        topic: '核心冲突',
        question: '主线冲突是什么？',
        options: [{ label: 'A' }, { label: 'B' }],
      });
    const reply = parseReply(raw);
    expect(reply.type).toBe('question');
  });
});

describe('extractThinking / parseReplyWithMeta', () => {
  it('collects <think> bodies and leading prose before the JSON', () => {
    const raw =
      '<think>内部推理一。</think>\n' +
      '我决定先问一个问题。\n' +
      JSON.stringify({ type: 'question', topic: 't', question: 'q', options: [{ label: 'a' }] });
    const thinking = extractThinking(raw);
    expect(thinking).toContain('内部推理一。');
    expect(thinking).toContain('我决定先问一个问题。');
    const meta = parseReplyWithMeta(raw);
    expect(meta.reply.type).toBe('question');
    expect(meta.thinking).toBe(thinking);
  });

  it('returns empty thinking for a bare reply', () => {
    expect(extractThinking(JSON.stringify({ type: 'text', content: 'hi' }))).toBe('');
    expect(extractThinking('普通一句话')).toBe('');
  });

  it('does not treat the opening bracket of a cards array as reasoning', () => {
    expect(extractThinking('[{"title":"甲","contentMd":"正文"}]')).toBe('');
  });
});

describe('splitStreamingContent', () => {
  it('reports no JSON and returns the whole buffer as thinking', () => {
    const split = splitStreamingContent('正在分析这本书的核心卖点与差异化');
    expect(split.jsonStarted).toBe(false);
    expect(split.thinking).toBe('正在分析这本书的核心卖点与差异化');
  });

  it('flags jsonStarted at {" and keeps the preceding reasoning', () => {
    const split = splitStreamingContent('先说结论。\n{"type":"cards","items":[');
    expect(split.jsonStarted).toBe(true);
    expect(split.thinking).toBe('先说结论。');
  });

  it('flags jsonStarted on a code fence opening', () => {
    const split = splitStreamingContent('思考中\n```json\n{"type":"cards"');
    expect(split.jsonStarted).toBe(true);
    expect(split.thinking).toBe('思考中');
  });

  it('strips <think> tags from the live thinking text', () => {
    const split = splitStreamingContent('<think>推理一下</think>先说结论');
    expect(split.jsonStarted).toBe(false);
    expect(split.thinking).toBe('推理一下先说结论');
  });

  it('flags jsonStarted on a bare array opening without treating `[` as reasoning', () => {
    const split = splitStreamingContent('[\n  {"categoryName":"作品","title":"甲"');
    expect(split.jsonStarted).toBe(true);
    expect(split.thinking).toBe('');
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

  it('flags a truncated bare cards array', () => {
    expect(isBrokenReply('[{"title":"甲","contentMd":"正文"')).toBe(true);
  });

  it('does not flag a complete bare cards array', () => {
    expect(isBrokenReply(JSON.stringify([{ title: '甲', contentMd: '正文' }]))).toBe(false);
  });

  it('does not flag plain text', () => {
    expect(isBrokenReply('你好，这是普通回答。')).toBe(false);
  });
});

describe('canonicalReply', () => {
  it('re-wraps a bare cards array into the cards envelope', () => {
    const out = canonicalReply(JSON.stringify([{ title: '甲', contentMd: '正文' }]));
    expect(JSON.parse(out)).toEqual({
      type: 'cards',
      items: [{ categoryName: '', title: '甲', contentMd: '正文' }],
    });
  });

  it('leaves text and already-canonical replies unchanged', () => {
    expect(canonicalReply('你好')).toBe('你好');
    const envelope = JSON.stringify({
      type: 'cards',
      items: [{ categoryName: '', title: '甲', contentMd: '正文' }],
    });
    expect(canonicalReply(envelope)).toBe(envelope);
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
