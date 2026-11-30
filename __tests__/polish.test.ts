/**
 * @format
 */

import { buildPolishMessages } from '../src/ai/polishMessages';
import {
  SUMMARY_SYSTEM_PROMPT,
  SUMMARY_USER_INSTRUCTION,
  buildSummaryMessages,
} from '../src/ai/summaryMessages';

describe('buildPolishMessages', () => {
  it('starts with a system turn when the scene has a prompt', () => {
    const messages = buildPolishMessages('润色这段', '原文');
    expect(messages).toEqual([
      { role: 'system', content: '润色这段' },
      { role: 'user', content: '原文' },
    ]);
  });

  it('omits an empty system prompt (default dialogue)', () => {
    expect(buildPolishMessages(null, '原文')).toEqual([{ role: 'user', content: '原文' }]);
    expect(buildPolishMessages('   ', '原文')).toEqual([{ role: 'user', content: '原文' }]);
  });

  it('appends a trimmed supplementary direction as a second user turn', () => {
    expect(buildPolishMessages('s', '原文', '  更简洁  ')).toEqual([
      { role: 'system', content: 's' },
      { role: 'user', content: '原文' },
      { role: 'user', content: '补充方向：更简洁' },
    ]);
  });

  it('drops a blank direction', () => {
    expect(buildPolishMessages(null, '原文', '   ')).toHaveLength(1);
    expect(buildPolishMessages(null, '原文', '')).toHaveLength(1);
  });
});

describe('summary prompt assembly', () => {
  it('prepends the scene system prompt and a minimal user instruction', () => {
    const messages = buildSummaryMessages('自定义摘要规则');
    expect(messages[0]).toEqual({ role: 'system', content: '自定义摘要规则' });
    expect(messages[1]).toEqual({ role: 'user', content: SUMMARY_USER_INSTRUCTION });
  });

  it('omits an empty system prompt', () => {
    expect(buildSummaryMessages(null)).toEqual([
      { role: 'user', content: SUMMARY_USER_INSTRUCTION },
    ]);
    expect(buildSummaryMessages('   ')).toEqual([
      { role: 'user', content: SUMMARY_USER_INSTRUCTION },
    ]);
  });

  it('exposes the built-in fallback prompt', () => {
    expect(SUMMARY_SYSTEM_PROMPT).toContain('摘要');
  });
});
