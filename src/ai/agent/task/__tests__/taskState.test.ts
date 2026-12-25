import { parseTaskState } from '../taskState';

describe('parseTaskState', () => {
  it('accepts the canonical task-state tool payload', () => {
    expect(parseTaskState({
      version: 1,
      goal: '生成作品卡',
      status: 'waiting_user',
      decisions: [{ key: '灵感', value: '古籍预言失踪案件', source: 'user', evidence: '我选择这个灵感' }],
      questions: [{ id: 'direction', question: '选择故事方向', status: 'open' }],
    }, '我选择这个灵感')).toMatchObject({
      goal: '生成作品卡', status: 'waiting_user',
      decisions: [{ key: '灵感', value: '古籍预言失踪案件', source: 'user' }],
      questions: [{ id: 'direction', status: 'open' }],
    });
  });

  it('rejects legacy or descriptive aliases instead of silently converting them', () => {
    expect(parseTaskState({
      goal: '生成作品卡', status: 'waiting_for_user',
      confirmed_decisions: [{ topic: '故事方向', decision: '民俗悬疑' }],
      pending_decisions: [{ topic: '主角身份' }],
    })).toBeNull();
  });

  it('rejects missing canonical fields', () => {
    expect(parseTaskState({ version: 1, goal: '生成作品卡', status: 'active', decisions: [] })).toBeNull();
  });

  it('rejects malformed decision and question entries', () => {
    expect(parseTaskState({
      version: 1, goal: '生成作品卡', status: 'active',
      decisions: [{ topic: '方向', decision: '民俗悬疑' }], questions: [],
    })).toBeNull();
    expect(parseTaskState({
      version: 1, goal: '生成作品卡', status: 'active', decisions: [],
      questions: [{ topic: '待确认问题' }],
    })).toBeNull();
  });
});
