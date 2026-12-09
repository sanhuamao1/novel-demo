/**
 * @format
 */

import { parseTurnContext } from '../src/lib/turnContext';

describe('parseTurnContext', () => {
  it('parses refs, render and the hidden hint', () => {
    const raw = JSON.stringify({
      turnRefs: [],
      turnRender: '## 关联内容',
      turnHint: '【卡片ID分配】abc123def456',
    });
    expect(parseTurnContext(raw)).toEqual({
      refs: [],
      render: '## 关联内容',
      hint: '【卡片ID分配】abc123def456',
    });
  });

  it('returns an empty hint for legacy or malformed context', () => {
    expect(parseTurnContext(JSON.stringify({ turnRender: 'R' })).hint).toBe('');
    expect(parseTurnContext('{bad').hint).toBe('');
    expect(parseTurnContext(null).hint).toBe('');
  });
});
