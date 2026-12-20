import { parseTaskState, restoreTaskState } from '../../../src/ai/agent/task/taskState';

const state = {
  version: 1,
  goal: '设计主角',
  status: 'active',
  decisions: [{ key: 'identity', value: '记者', source: 'user', evidence: '改成记者' }],
  questions: [],
};

it('requires user evidence for new confirmed decisions', () => {
  expect(parseTaskState(state, '改成记者')?.decisions[0].source).toBe('user');
  expect(parseTaskState(state, '继续设计')?.decisions[0].source).toBe('ai_proposal');
  expect(parseTaskState(state, '继续设计', parseTaskState(state, '改成记者'))?.decisions[0].source).toBe('user');
});

it('restores the latest completed assistant snapshot and skips corrupt messages', () => {
  const restored = restoreTaskState([
    { role: 'assistant', status: 'done', meta_json: JSON.stringify({ taskState: state }) },
    { role: 'assistant', status: 'done', meta_json: '{' },
    { role: 'assistant', status: 'streaming', meta_json: JSON.stringify({ taskState: { ...state, goal: '未完成' } }) },
  ]);
  expect(restored?.goal).toBe('设计主角');
});

it('rejects invalid state shapes', () => {
  expect(parseTaskState({ version: 2 })).toBeNull();
});
