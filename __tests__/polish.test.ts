/**
 * @format
 */

import { buildPolishMessages } from '../src/ai/polishMessages';
import {
  SUMMARY_MAX_CONTENT,
  SUMMARY_SYSTEM_PROMPT,
  buildSummaryMessages,
  truncateSummaryContent,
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
  it('uses the fixed system prompt and includes the chapter title and body', () => {
    const messages = buildSummaryMessages('第一章', '正文内容');
    expect(messages[0]).toEqual({ role: 'system', content: SUMMARY_SYSTEM_PROMPT });
    expect(messages[1].role).toBe('user');
    expect(messages[1].content).toContain('第一章');
    expect(messages[1].content).toContain('正文内容');
  });

  it('falls back to 未命名章节 for a blank title', () => {
    expect(buildSummaryMessages('   ', '正文')[1].content).toContain('未命名章节');
  });

  it('overrides the system prompt when one is provided (scene-driven)', () => {
    const messages = buildSummaryMessages('第一章', '正文', '自定义摘要规则');
    expect(messages[0]).toEqual({ role: 'system', content: '自定义摘要规则' });
  });

  it('truncates the body at the configured limit', () => {
    const long = '甲'.repeat(SUMMARY_MAX_CONTENT + 500);
    expect(truncateSummaryContent(long)).toHaveLength(SUMMARY_MAX_CONTENT);
    expect(buildSummaryMessages('标题', long)[1].content).toContain('甲'.repeat(10));
  });
});
