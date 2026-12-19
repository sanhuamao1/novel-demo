import { executeTool } from '../../../src/ai/agent/tools/executors';
import { parseToolError } from '../../../src/ai/agent/tools/executors/toolErrors';

const ctx = { db: {} as never, bookId: null };

describe('executeTool error boundaries', () => {
  it('returns an explicit unknown-tool error', async () => {
    const result = parseToolError(await executeTool('not_a_tool', '{}', ctx));
    expect(result).toMatchObject({ errorCode: 'unknown_tool', retryable: false });
  });

  it('blocks book retrieval without a bound book', async () => {
    const result = parseToolError(await executeTool('search_cards', '{"query":"主角"}', ctx));
    expect(result).toMatchObject({ errorCode: 'permission_denied', retryable: false });
  });

  it('rejects malformed JSON arguments before executor dispatch', async () => {
    const result = parseToolError(await executeTool('read_template', '{bad json', ctx));
    expect(result).toMatchObject({ errorCode: 'invalid_arguments', retryable: false });
  });
});
