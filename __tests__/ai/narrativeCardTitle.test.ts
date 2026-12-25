import { agentResultFromTerminal } from '../../src/ai/agent/result/agentResult';

const card = (title: unknown) => ({
  categoryName: '关系线', title, contentMd: '## 二、变化机制\n- 靠近或疏离的条件：共同目标',
});

test('new AI cards require a real title instead of silently becoming 未命名', () => {
  for (const title of ['', '  ', '未命名', undefined]) {
    expect(agentResultFromTerminal('emit_cards', JSON.stringify({ items: [card(title)] }))).toBeNull();
  }
  expect(agentResultFromTerminal('emit_cards', JSON.stringify({ items: [
    { categoryName: '人物', title: '林舟', contentMd: '## 身份\n- 职业：船工' },
    card('林舟与沈青的关系'),
  ] }))).toMatchObject({ kind: 'cards', items: [
    { title: '林舟' }, { title: '林舟与沈青的关系' },
  ] });
  expect(agentResultFromTerminal('emit_cards', JSON.stringify({ items: [
    card('林舟与沈青的关系'), card('未命名'),
  ] }))).toBeNull();
  expect(agentResultFromTerminal('emit_cards', JSON.stringify({ items: [{
    ...card('林舟与沈青的关系'), contentMd: '## 定位\n- 线名：林舟与沈青的关系',
  }] }))).toBeNull();
});
