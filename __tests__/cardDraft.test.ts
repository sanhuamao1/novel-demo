import { CARD_MODULES } from '../src/db/prompts';
import { withTemplate, writtenContent } from '../src/lib/cardDraft';

test.each(CARD_MODULES)('$name leaves no empty fields in a saved draft', ({ template, key }) => {
  const draft = withTemplate('', template);
  expect(writtenContent(draft.text, draft)).toBe('');
  const field = template.split('\n').find(line => line.endsWith('：'))!;
  const filled = template.replace(field, field + '示例');
  expect(writtenContent(filled, draft)).toBe(template.split('\n')[0] + '\n\n' + field + '示例');
  if (key.startsWith('narrative_')) expect(template).toMatch(/^## 变化机制/);
});

test('clearing a template preserves existing text, Markdown and newly filled sections', () => {
  const body = '## 已有记录\n\n- 身份：\n自定义内容';
  const draft = withTemplate(body, '## 设定\n\n- 身份：\n- 年龄：\n\n## 经历\n\n- 过去：');
  expect(writtenContent(draft.text, draft)).toBe(body);
  const filled = draft.text.replace('- 年龄：', '- 年龄：18').replace('- 过去：', '- 过去：从军\n后回乡');
  expect(writtenContent(filled, draft)).toBe(body + '\n\n## 设定\n\n- 年龄：18\n\n## 经历\n\n- 过去：从军\n后回乡');
  expect(writtenContent('自由记录', draft)).toBe('自由记录');
  expect(writtenContent(body, null)).toBe(body);
});

test('switching templates skips existing fields and keeps the saved text on clear', () => {
  const body = '## 设定\n\n- 身份：旅人';
  const draft = withTemplate(body, '## 设定\n\n- 身份：\n- 技能：');
  expect(draft.text.match(/身份：/g)).toHaveLength(1);
  expect(draft.text).toBe(body + '\n- 技能：');
  expect(writtenContent(draft.text + '剑术', draft)).toBe(body + '\n- 技能：剑术');
  expect(writtenContent(draft.text, draft)).toBe(body);
  expect(writtenContent(draft.text.replace('旅人', '商人'), draft)).toBe(body.replace('旅人', '商人'));
});
