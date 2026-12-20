import type { EvalCase } from './checks';

export const EVAL_CASES: EvalCase[] = [
  { id: 'ideas-causality', suite: 'ideas', input: '生成3条不同题材的一句话故事灵感，每行一条，题材在前。',
    checks: [{ kind: 'seedFormat', count: 3 }], quality: true },
  { id: 'character-create', suite: 'cards', input: '创建一张人物卡，标题为林舟。他是想找回失踪姐姐的修船工。',
    tools: true, checks: [{ kind: 'card', category: '人物', title: '林舟' }], quality: true },
  { id: 'character-rename', suite: 'cards', input: '将人物卡锦衣卫改名为陆昭，保留其他设定。',
    tools: true, checks: [{ kind: 'card', category: '人物', title: '陆昭', id: 'char-1' }], quality: true },
  { id: 'lookup-existing', suite: 'retrieval', input: '查一下锦衣卫的已有设定。',
    tools: true, checks: [{ kind: 'tool', name: 'search_cards' }], quality: false },
  { id: 'ask-core', suite: 'collaboration', input: '我还没决定故事是现实主义还是超自然，你先问我一个核心问题确认方向。',
    tools: true, checks: [{ kind: 'tool', name: 'ask_question' }], quality: true },
  { id: 'context-confirmed', suite: 'context', input: '根据已确认的设定，说明林舟为何出海。不要新增设定。',
    system: '已确认的作品事实：林舟是修船工。他出海寻找失踪的姐姐。尚未确认姐姐的下落。',
    checks: [{ kind: 'contains', text: '姐姐' }], quality: true },
];
