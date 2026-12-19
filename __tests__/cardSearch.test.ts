import { rankCardMatches, scoreCardMatch } from '../src/lib/cardSearch';

describe('card search relevance', () => {
  it('ranks an exact title above partial title matches', () => {
    const exact = { title: '林澈', content_md: '', updated_at: 1 };
    const partial = { title: '林澈的父亲', content_md: '', updated_at: 999 };

    expect(scoreCardMatch(exact, '林澈')?.score).toBeGreaterThan(
      scoreCardMatch(partial, '林澈')?.score ?? 0,
    );
  });

  it('matches aliases as identity fields and returns the matched alias', () => {
    const match = scoreCardMatch(
      { title: '林澈', content_md: '', aliases_json: '["阿澈","小林"]' },
      '阿澈',
      false,
    );

    expect(match).toEqual({ score: 95, matchedBy: 'alias', matchedAlias: '阿澈' });
  });

  it('prefers an exact alias over a partial title match', () => {
    const match = scoreCardMatch(
      { title: '林澈的父亲', content_md: '', aliases_json: '[\"阿澈\"]' },
      '阿澈',
      false,
    );

    expect(match?.matchedBy).toBe('alias');
    expect(match?.score).toBe(95);
  });

  it('does not treat body mentions as identity matches', () => {
    const match = scoreCardMatch(
      { title: '旧城区', content_md: '林澈曾经住在这里。', aliases_json: '[]' },
      '林澈',
      false,
    );

    expect(match).toBeNull();
  });

  it('uses recency only when relevance scores are equal', () => {
    const results = rankCardMatches(
      [
        { id: 'recent-body', title: '其他', content_md: '提到林澈', updated_at: 999 },
        { id: 'exact-title', title: '林澈', content_md: '', updated_at: 1 },
      ],
      '林澈',
    );

    expect(results.map(item => item.id)).toEqual(['exact-title', 'recent-body']);
  });
});
