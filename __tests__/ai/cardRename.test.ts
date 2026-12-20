import { repairCharacterRename } from '../../src/lib/cardRename';

const card = {
  id: 'person-1', categoryName: '人物', title: '锦衣卫',
  contentMd: '## 基础信息\n- 姓名：沈砚\n- 身份：锦衣卫',
};

test('moves a legacy name into the title for a requested rename', () => {
  expect(repairCharacterRename(card, '锦衣卫', '把锦衣卫改名为沈砚')).toEqual({
    ...card, title: '沈砚', contentMd: '## 基础信息\n- 身份：锦衣卫',
  });
});

test('handles a selected name and leaves unrelated edits alone', () => {
  expect(repairCharacterRename(card, '锦衣卫', '人物名字：沈砚').title).toBe('沈砚');
  expect(repairCharacterRename(card, '锦衣卫', '补充人物背景')).toEqual(card);
});
