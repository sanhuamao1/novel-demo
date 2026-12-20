import { cardPreview, readSections } from '../../../src/lib/cardAttributes';
import { matchExcerpt, rankCardMatches } from '../../../src/ai/retrieval/cardSearch';

it('previews filled content without including generation guides', () => {
  const body = '## 基础\n身份：记者\n## 经历\n曾调查失踪案。\n```guide\n秘密生成指引\n```';
  const preview = cardPreview(body, 'character');
  expect(preview).toContain('记者');
  expect(preview).not.toContain('秘密生成指引');
  expect(preview.length).toBeLessThanOrEqual(500);
  expect(matchExcerpt(body, '失踪案')).toContain('失踪案');
  expect(matchExcerpt(body, '秘密生成指引')).toBeUndefined();
});

it('prefers exact section names and title matches', () => {
  expect(readSections('## 人物经历\n旧事\n## 经历\n新事', ['经历']).sections['经历']).toBe('新事');
  const rows = [
    { title: '其他', content_md: '林舟出现' },
    { title: '林舟', content_md: '记者' },
  ];
  expect(rankCardMatches(rows, '林舟')[0].title).toBe('林舟');
});
