/**
 * @format
 */

import {
  nextCopyTitle,
  resolveCardCategory,
  type CategoryLite,
} from '../src/lib/adoptCards';

const categories: CategoryLite[] = [
  { id: 'cat_character', name: '人物', builtin_key: 'character' },
  { id: 'cat_place', name: '地点', builtin_key: 'place' },
  { id: 'CustomId', name: '自定义', builtin_key: null },
];

describe('resolveCardCategory', () => {
  it('matches a builtin_key first', () => {
    expect(resolveCardCategory({ categoryId: 'character' }, categories, null)).toBe(
      'cat_character',
    );
  });

  it('matches a category id', () => {
    expect(resolveCardCategory({ categoryId: 'cat_place' }, categories, null)).toBe('cat_place');
    expect(resolveCardCategory({ categoryId: 'CustomId' }, categories, null)).toBe('CustomId');
  });

  it('tolerates surrounding whitespace and case', () => {
    expect(resolveCardCategory({ categoryId: '  CHARACTER ' }, categories, null)).toBe(
      'cat_character',
    );
    expect(resolveCardCategory({ categoryId: ' customid ' }, categories, null)).toBe('CustomId');
  });

  it('prefers a builtin_key hit over an id hit', () => {
    const tricky: CategoryLite[] = [
      { id: 'other', name: '别的', builtin_key: 'character' },
      { id: 'character', name: '人物', builtin_key: null },
    ];
    expect(resolveCardCategory({ categoryId: 'character' }, tricky, null)).toBe('other');
  });

  it('falls back to the anchor category, then null', () => {
    expect(resolveCardCategory({ categoryId: 'unknown' }, categories, 'cat_place')).toBe(
      'cat_place',
    );
    expect(resolveCardCategory({ categoryId: '' }, categories, 'anchor')).toBe('anchor');
    expect(resolveCardCategory({ categoryId: '' }, categories, null)).toBeNull();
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
