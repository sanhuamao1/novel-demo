/**
 * @format
 */

import {
  formatCardIdHint,
  makeStageCardIds,
  STAGE_CARD_ID_POOL_SIZE,
} from '../src/lib/cardIdPool';

describe('stage card id pool', () => {
  it('makes distinct ids in the normal makeId format', () => {
    const ids = makeStageCardIds();
    expect(ids).toHaveLength(STAGE_CARD_ID_POOL_SIZE);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]{12}$/);
    }
  });

  it('lists every id in the hidden hint', () => {
    const ids = ['abc123def456', 'xyz789uvw012'];
    const hint = formatCardIdHint(ids);
    expect(hint).toContain('【卡片ID分配】');
    for (const id of ids) {
      expect(hint).toContain(id);
    }
    expect(hint).toContain('[[c:<卡片ID>|<姓名>]]');
    expect(hint).toContain('不得改写或另造');
  });

  it('returns an empty hint when there are no ids', () => {
    expect(formatCardIdHint([])).toBe('');
  });
});
