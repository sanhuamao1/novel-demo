/**
 * @format
 */

import { normalizeAliases, parseAliases, serializeAliases } from '../src/lib/aliases';
import {
  activeMentions,
  activeTargetCount,
  countTermOccurrences,
  findMentionMatches,
  maskMentions,
  parseBodyAliases,
  targetAliases,
  type MentionTarget,
} from '../src/lib/mentions';

const targets: MentionTarget[] = [
  {
    id: 'char1',
    title: '林澈',
    categoryName: '人物',
    aliases: ['林队长', '阿澈', '零号调查员'],
  },
  {
    id: 'org1',
    title: '北境调查局',
    categoryName: '组织',
    aliases: ['北境局', '调查局', 'NBI'],
  },
  {
    id: 'place1',
    title: '落雁城',
    categoryName: '地点',
    aliases: [],
  },
];

describe('aliases helpers', () => {
  it('parses, trims, de-duplicates and serializes aliases', () => {
    expect(parseAliases('["阿澈"," 阿澈 ","林队长",""]')).toEqual(['阿澈', '林队长']);
    expect(parseAliases('not json')).toEqual([]);
    expect(normalizeAliases('abc')).toEqual([]);
    expect(serializeAliases(['a', ' a ', 'b'])).toBe('["a","b"]');
  });

  it('reads skeleton body alias fields and merges with stored aliases', () => {
    const body = '## 二、基础信息\n- 姓名：林澈\n- 别名：阿澈、林队长\n';
    expect(parseBodyAliases(body)).toEqual(['阿澈', '林队长']);
    expect(targetAliases('["小澈"]', body)).toEqual(['小澈', '阿澈', '林队长']);
  });
});

describe('findMentionMatches', () => {
  it('matches titles and aliases with counts', () => {
    const body = '林澈在北境调查局工作，后来林队长加入了调查局。';
    const matches = findMentionMatches(body, targets);
    expect(matches.map(match => [match.mentionText, match.occurrenceCount])).toEqual([
      ['林澈', 1],
      ['北境调查局', 1],
      ['林队长', 1],
      ['调查局', 1],
    ]);
  });

  it('prefers longer terms over overlapping shorter ones', () => {
    const body = '北境调查局调查局';
    const matches = findMentionMatches(body, targets);
    expect(matches[0]).toMatchObject({
      mentionText: '北境调查局',
      occurrenceCount: 1,
    });
    expect(matches.some(match => match.mentionText === '调查局')).toBe(true);
  });

  it('reports ambiguity when a term maps to several cards', () => {
    const duplicate: MentionTarget[] = [
      { id: 'a', title: '林澈', categoryName: '人物', aliases: ['阿澈'] },
      { id: 'b', title: '林澈', categoryName: '人物', aliases: ['阿澈'] },
    ];
    const matches = findMentionMatches('阿澈来了', duplicate);
    expect(matches).toHaveLength(1);
    expect(matches[0].mentionText).toBe('阿澈');
    expect(matches[0].candidates.map(candidate => candidate.id)).toEqual(['a', 'b']);
  });

  it('skips code blocks, inline code and ASCII word interiors', () => {
    const body = '`NBI` 和 ```\n林澈\n``` 以及 NBIS';
    const matches = findMentionMatches(body, targets);
    expect(matches).toEqual([]);
    expect(countTermOccurrences('a NBI b', 'NBI')).toBe(1);
    expect(countTermOccurrences('NBIS', 'NBI')).toBe(0);
  });
});

describe('maskMentions', () => {
  it('replaces confirmed mentions with placeholders in order', () => {
    const md = '林澈在北境调查局，林澈离开了。';
    const { masked, map } = maskMentions(md, [
      { text: '林澈', targetId: 'char1' },
      { text: '北境调查局', targetId: 'org1' },
    ]);
    expect(masked).not.toContain('林澈');
    expect(masked).not.toContain('北境调查局');
    expect(map.map(token => token.id)).toEqual(['char1', 'org1', 'char1']);
    expect(map.map(token => token.name)).toEqual(['林澈', '北境调查局', '林澈']);
  });

  it('keeps unconfirmed text untouched', () => {
    const md = '林澈在落雁城。';
    const { masked, map } = maskMentions(md, [{ text: '林澈', targetId: 'char1' }]);
    expect(masked).toContain('落雁城');
    expect(map).toHaveLength(1);
  });
});

describe('active mentions', () => {
  const rows = [
    { mention_text: '林澈', target_item_id: 'char1' },
    { mention_text: '阿澈', target_item_id: 'char1' },
    { mention_text: '调查局', target_item_id: 'org1' },
  ];

  it('drops records whose text was removed and de-duplicates target counts', () => {
    expect(activeMentions('林澈和阿澈来了', rows).map(item => item.text)).toEqual([
      '林澈',
      '阿澈',
    ]);
    expect(activeTargetCount('林澈和阿澈来了', rows)).toBe(1);
    expect(activeTargetCount('林澈在北境调查局', rows)).toBe(2);
  });
});
