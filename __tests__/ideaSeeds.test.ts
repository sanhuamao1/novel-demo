/**
 * @format
 */

import { parseSeeds } from '../src/lib/ideaSeeds';

describe('parseSeeds', () => {
  it('splits lines and strips list markers and quotes', () => {
    const raw = [
      '- 一个失忆的剑修在都市开起了面馆。',
      '2. "女捕快与狐妖被迫搭档查案。"',
      '• 「被逐出师门的少年捡到一本禁书。」',
      '（3）末日里只有她能听见怪物的心声。',
    ].join('\n');
    expect(parseSeeds(raw, 4)).toEqual([
      '一个失忆的剑修在都市开起了面馆。',
      '女捕快与狐妖被迫搭档查案。',
      '被逐出师门的少年捡到一本禁书。',
      '末日里只有她能听见怪物的心声。',
    ]);
  });

  it('keeps the [类型] prefix intact', () => {
    const raw = [
      '[都市言情] 失忆的剑修在都市开起了面馆。',
      '- [玄幻] 被逐出师门的少年捡到一本禁书。',
    ].join('\n');
    expect(parseSeeds(raw, 4)).toEqual([
      '[都市言情] 失忆的剑修在都市开起了面馆。',
      '[玄幻] 被逐出师门的少年捡到一本禁书。',
    ]);
  });

  it('drops empty lines and duplicates', () => {
    const raw = '想法A\n\n想法A\n想想B\n';
    expect(parseSeeds(raw, 5)).toEqual(['想法A', '想想B']);
  });

  it('caps at the requested count', () => {
    const raw = '一\n二\n三\n四\n五';
    expect(parseSeeds(raw, 2)).toEqual(['一', '二']);
  });

  it('returns empty for blank input', () => {
    expect(parseSeeds('   \n\n ', 4)).toEqual([]);
  });
});
