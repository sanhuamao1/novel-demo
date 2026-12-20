import { applyQuestionAnswer, recordQuestion, resolvedQuestionTopic } from '../../../src/ai/agent/task/collaboration';
import type { ReplyQuestion } from '../../../src/lib/question';

const question: ReplyQuestion = {
  topic: '职业', question: '主角的职业是什么？', multiple: false, allowCustom: true,
  options: [{ label: '记者', recommended: true }, { label: '医生' }],
};

it('records a question and closes it with the user selection', () => {
  const pending = recordQuestion(null, question, '设计主角');
  expect(pending.status).toBe('waiting_user');
  const answered = applyQuestionAnswer(pending, question, '职业：记者');
  expect(answered?.questions[0].status).toBe('answered');
  expect(answered?.decisions[0]).toMatchObject({ key: '职业', value: '记者', source: 'user' });
  expect(answered?.status).toBe('active');
  expect(resolvedQuestionTopic(answered, '职业')).toBe(true);
});

it('keeps skipped choices unconfirmed and ignores unrelated messages', () => {
  const pending = recordQuestion(null, question, '设计主角');
  const skipped = applyQuestionAnswer(pending, question, '这个先不定，由你替我决定');
  expect(skipped?.questions[0].status).toBe('skipped');
  expect(skipped?.decisions).toHaveLength(0);
  expect(resolvedQuestionTopic(skipped, '职业')).toBe(true);
  expect(resolvedQuestionTopic(skipped, '结局')).toBe(false);
  expect(applyQuestionAnswer(pending, question, '换个话题')).toBe(pending);
});
