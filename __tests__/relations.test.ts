/**
 * @format
 */

import { parseLegacyRelations } from '../src/db/migrations';
import {
  isDuplicateRelation,
  isRelationDirection,
  itemPosition,
  otherEndpoint,
  relationTitleLine,
} from '../src/lib/relations';

describe('relation direction helpers', () => {
  it('validates the three direction values', () => {
    expect(isRelationDirection('directed')).toBe(true);
    expect(isRelationDirection('bidirectional')).toBe(true);
    expect(isRelationDirection('undirected')).toBe(true);
    expect(isRelationDirection('both')).toBe(false);
  });

  it('keeps original source/target orientation for display', () => {
    expect(
      relationTitleLine({
        source_item_id: 'a',
        target_item_id: 'b',
        source_title: 'A',
        target_title: 'B',
        direction: 'directed',
      }),
    ).toBe('A → B');
    expect(itemPosition({ source_item_id: 'a', target_item_id: 'b' }, 'b')).toBe('target');
    expect(
      otherEndpoint({
        source_item_id: 'a',
        target_item_id: 'b',
        position: 'target',
      }),
    ).toBe('a');
  });
});

describe('isDuplicateRelation', () => {
  const base = {
    source_item_id: 'a',
    target_item_id: 'b',
    direction: 'directed' as const,
    description: '师徒',
  };

  it('treats A→B and B→A as different directed relations', () => {
    expect(
      isDuplicateRelation(base, { ...base, source_item_id: 'b', target_item_id: 'a' }),
    ).toBe(false);
    expect(isDuplicateRelation(base, { ...base })).toBe(true);
  });

  it('ignores endpoint order for bidirectional and undirected relations', () => {
    for (const direction of ['bidirectional', 'undirected'] as const) {
      const relation = { ...base, direction };
      expect(
        isDuplicateRelation(relation, {
          ...relation,
          source_item_id: 'b',
          target_item_id: 'a',
        }),
      ).toBe(true);
    }
  });

  it('allows the same endpoints with different descriptions or directions', () => {
    expect(isDuplicateRelation(base, { ...base, description: '监视' })).toBe(false);
    expect(
      isDuplicateRelation(base, { ...base, direction: 'bidirectional' }),
    ).toBe(false);
  });
});

describe('parseLegacyRelations', () => {
  it('maps forward/both/own lines to the new directions', () => {
    const result = parseLegacyRelations(
      'A#aaaaaaaaaaaa -> B#bbbbbbbbbbbb | 师徒\n' +
        'C#cccccccccccc - D#dddddddddddd | 旧识\n' +
        'E#eeeeeeeeeeee > F#ffffffffffff | 弟子',
    );
    expect(result.errors).toHaveLength(0);
    expect(result.relations).toEqual([
      {
        fromTitle: 'A',
        fromId: 'aaaaaaaaaaaa',
        toTitle: 'B',
        toId: 'bbbbbbbbbbbb',
        direction: 'directed',
        description: '师徒',
      },
      {
        fromTitle: 'C',
        fromId: 'cccccccccccc',
        toTitle: 'D',
        toId: 'dddddddddddd',
        direction: 'bidirectional',
        description: '旧识',
      },
      {
        fromTitle: 'E',
        fromId: 'eeeeeeeeeeee',
        toTitle: 'F',
        toId: 'ffffffffffff',
        direction: 'directed',
        description: '归属',
      },
    ]);
  });

  it('keeps title-only endpoints and reports unparseable lines', () => {
    const result = parseLegacyRelations('张三 -> 李四\nbad => line\n# comment');
    expect(result.relations).toHaveLength(1);
    expect(result.relations[0]).toMatchObject({
      fromTitle: '张三',
      fromId: '',
      toTitle: '李四',
      toId: '',
    });
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].raw).toBe('bad => line');
  });
});
