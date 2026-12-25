export type TaskState = {
  version: 1;
  goal: string;
  status: 'active' | 'waiting_user' | 'completed';
  decisions: { key: string; value: string; source: 'user' | 'existing_data' | 'inference' | 'ai_proposal'; evidence?: string; scope?: 'book' }[];
  questions: { id: string; question: string; status: 'open' | 'answered' | 'skipped' }[];
  forgetBookMemory?: { key: string; evidence: string }[];
};

export function parseTaskState(input: unknown, userText?: string, previous?: TaskState | null): TaskState | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const s = input as TaskState;
  if (s.version !== 1 || typeof s.goal !== 'string' || !s.goal.trim() || !['active','waiting_user','completed'].includes(s.status) || !Array.isArray(s.decisions) || !Array.isArray(s.questions)) return null;
  if (s.decisions.length > 40 || s.questions.length > 20) return null;
  if (!s.decisions.every(d => d && typeof d.key === 'string' && typeof d.value === 'string' && ['user','existing_data','inference','ai_proposal'].includes(d.source))) return null;
  if (!s.questions.every(q => q && typeof q.id === 'string' && typeof q.question === 'string' && ['open','answered','skipped'].includes(q.status))) return null;
  const decisions = s.decisions.map(d => ({
    key: d.key.slice(0, 100), value: d.value.slice(0, 1000),
    source: d.source === 'user' && userText !== undefined &&
      !previous?.decisions.some(old => old.source === 'user' && old.key === d.key && old.value === d.value) &&
      !(typeof d.evidence === 'string' && d.evidence.trim() && userText.includes(d.evidence)) ? 'ai_proposal' as const : d.source,
    ...(typeof d.evidence === 'string' ? { evidence: d.evidence.slice(0, 1000) } : {}),
    ...(d.scope === 'book' && d.source === 'user' && typeof d.evidence === 'string' &&
      d.evidence.trim() && (userText === undefined || userText.includes(d.evidence) ||
        previous?.decisions.some(old => old.scope === 'book' && old.key === d.key && old.value === d.value && old.source === 'user'))
      ? { scope: 'book' as const } : {}),
  }));
  const questions = s.questions.map(q => ({ ...q, id: q.id.slice(0, 100), question: q.question.slice(0, 1000) }));
  const forgetBookMemory = Array.isArray(s.forgetBookMemory) ? s.forgetBookMemory
    .filter(x => x && typeof x.key === 'string' && typeof x.evidence === 'string' &&
      x.evidence.trim() && userText !== undefined && userText.includes(x.evidence))
    .slice(0, 30) : [];
  return { version: 1, goal: s.goal.slice(0, 1000), status: s.status, decisions, questions,
    ...(forgetBookMemory.length ? { forgetBookMemory } : {}) };
}

export function restoreTaskState(messages: { role: string; status: string; meta_json: string }[]): TaskState | null {
  for (const message of [...messages].reverse()) {
    if (message.role !== 'assistant' || message.status !== 'done') continue;
    try {
      const state = parseTaskState(JSON.parse(message.meta_json).taskState);
      if (state) return state;
    } catch { /* Ignore malformed metadata. */ }
  }
  return null;
}

export const TASK_STATE_TOOL = {
  type: 'function' as const,
  function: {
    name: 'update_task_state',
    description: '保存当前任务状态。仅在目标、决策或问题发生变化时调用。必须提交完整快照：version=1、goal、status(active/waiting_user/completed)、decisions数组(key/value/source)、questions数组(id/question/status)。不要使用 confirmed_decisions 或 pending_decisions 字段。',
    parameters: {
      type: 'object',
      properties: {
        version: { type: 'number', enum: [1] },
        goal: { type: 'string' },
        status: { type: 'string', enum: ['active','waiting_user','completed'] },
        decisions: { type: 'array', items: { type: 'object', properties: {
          key: { type: 'string' }, value: { type: 'string' },
          source: { type: 'string', enum: ['user','existing_data','inference','ai_proposal'] },
          evidence: { type: 'string', description: '用户本轮原话，只有明确确认才使用 user 来源' },
          scope: { type: 'string', enum: ['book'], description: '仅当作者明确要求作为本作品长期约束记住时填写' },
        }, required: ['key','value','source'] } },
        questions: { type: 'array', items: { type: 'object', properties: {
          id: { type: 'string' }, question: { type: 'string' },
          status: { type: 'string', enum: ['open','answered','skipped'] },
        }, required: ['id','question','status'] } },
        forgetBookMemory: { type: 'array', items: { type: 'object', properties: {
          key: { type: 'string' }, evidence: { type: 'string' },
        }, required: ['key','evidence'] } },
      },
      required: ['version','goal','status','decisions','questions'],
    },
  },
};

export const TASK_RULES = '任务状态由 update_task_state 保存。工具参数必须严格使用 version、goal、status、decisions、questions 字段；status 仅使用 active、waiting_user、completed；decisions 每项使用 key、value、source，questions 每项使用 id、question、status。简单任务可直接回答。复杂任务保留有效目标、决策和问题。用户明确回答后关闭对应问题，并在 user 决策的 evidence 中引用本轮原话。推断和建议保持各自来源。作者明确要求跨会话记住本作品约束时，必须调用 update_task_state 并为该 user 决策填写 scope=book 和本轮原话 evidence；明确要求忘记时使用 forgetBookMemory，附本轮原话 evidence。修改长期决策时沿用原 key 并附 scope 和本轮 evidence。切换任务时清除无关问题，修改方向时移除或重新评估受影响决策。状态仅用于协作，不写入作品资料。';
