import {
  classifyToolFailure,
  parseToolError,
  toolError,
} from '../../../src/ai/agent/tools/executors/toolErrors';

describe('tool error contract', () => {
  it('round-trips a machine-readable tool error', () => {
    const raw = toolError('transient', 'database is locked', true);
    expect(parseToolError(raw)).toEqual({
      error: 'database is locked',
      errorCode: 'transient',
      retryable: true,
    });
  });

  it('does not classify successful tool payloads as errors', () => {
    expect(parseToolError(JSON.stringify({ count: 0, items: [] }))).toBeNull();
  });

  it.each([
    ['参数不是合法 JSON', 'invalid_arguments', false],
    ['未找到卡片', 'not_found', false],
    ['当前会话尚未绑定作品', 'permission_denied', false],
    ['database is locked', 'transient', true],
    ['unexpected driver failure', 'execution_failed', false],
  ] as const)('classifies %s', (message, errorCode, retryable) => {
    expect(classifyToolFailure(message)).toEqual({ error: message, errorCode, retryable });
  });
});
