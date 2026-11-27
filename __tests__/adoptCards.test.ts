/**
 * @format
 */

import {
  nextCopyTitle,
  resolveCardCategory,
  type CategoryLite,
} from '../src/lib/adoptCards';

const categories: CategoryLite[] = [
  { id: 'cat_character', name: '人物', icon: 'user' },
  { id: 'cat_place', name: '地点', icon: 'map' },
  { id: 'CustomId', name: '自定义', icon: null },
];

describe('resolveCardCategory', () => {
  it('matches by category name', () => {
    expect(resolveCardCategory({ categoryName: '人物' }, categories, null)).toBe(
      'cat_character',
    );
    expect(resolveCardCategory({ categoryName: '自定义' }, categories, null)).toBe(
      'CustomId',
    );
  });

  it('tolerates surrounding whitespace', () => {
    expect(resolveCardCategory({ categoryName: '  地点 ' }, categories, null)).toBe(
      'cat_place',
    );
  });

  it('prefers the scene target category when bound', () => {
    expect(
      resolveCardCategory({ categoryName: '人物' }, categories, 'cat_place'),
    ).toBe('cat_place');
  });

  it('ignores a scene target that no longer exists', () => {
    expect(
      resolveCardCategory({ categoryName: '人物' }, categories, 'missing'),
    ).toBe('cat_character');
  });

  it('returns null when nothing matches', () => {
    expect(resolveCardCategory({ categoryName: '不存在' }, categories, null)).toBeNull();
    expect(resolveCardCategory({ categoryName: '' }, categories, null)).toBeNull();
  });

  it('takes the first category on a duplicate name', () => {
    const dup: CategoryLite[] = [
      { id: 'a', name: '人物', icon: null },
      { id: 'b', name: '人物', icon: null },
    ];
    expect(resolveCardCategory({ categoryName: '人物' }, dup, null)).toBe('a');
  });
});

describe('nextCopyTitle', () => {
  it('keeps the base title when free', () => {
    expect(nextCopyTitle('铁无咎', new Set())).toBe('铁无咎');
    expect(nextCopyTitle('  铁无咎  ', new Set(['苏晚']))).toBe('铁无咎');
  });

  it('appends 副本 and then a numeric suffix', () => {
    expect(nextCopyTitle('铁无咎', new Set(['铁无咎']))).toBe('铁无咎 副本');
    expect(nextCopyTitle('铁无咎', new Set(['铁无咎', '铁无咎 副本']))).toBe('铁无咎 副本 2');
    expect(
      nextCopyTitle('铁无咎', new Set(['铁无咎', '铁无咎 副本', '铁无咎 副本 2'])),
    ).toBe('铁无咎 副本 3');
  });

  it('falls back to 未命名 for a blank base', () => {
    expect(nextCopyTitle('   ', new Set())).toBe('未命名');
  });
});
