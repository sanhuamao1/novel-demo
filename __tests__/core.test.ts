/**
 * @format
 */

import { SEED_EXPECTED } from '../src/db/seed';
import { makeId } from '../src/lib/id';

describe('makeId', () => {
  it('generates a 12-character id by default', () => {
    const id = makeId();
    expect(id).toHaveLength(12);
    expect(/^[0-9a-z]+$/.test(id)).toBe(true);
  });

  it('honours a custom length', () => {
    expect(makeId(6)).toHaveLength(6);
    expect(makeId(24)).toHaveLength(24);
  });

  it('does not collide in a small sample', () => {
    const ids = new Set(Array.from({ length: 200 }, () => makeId()));
    expect(ids.size).toBe(200);
  });
});

describe('seed counts', () => {
  it('matches the M7.5 spec (8 categories / 15 templates / 2 global scenes)', () => {
    expect(SEED_EXPECTED).toEqual({
      categories: 8,
      skeletons: 9,
      prompts: 4,
      outputs: 2,
      templates: 15,
      scenes: 3,
    });
  });
});
