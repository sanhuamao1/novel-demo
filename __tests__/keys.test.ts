/**
 * @format
 */

import { CARD_MODULES } from '../src/db/prompts';
import { PRESET_CATEGORIES } from '../src/db/presets';
import { DEFAULT_CATEGORY_ICONS } from '../src/lib/categoryIcon';
import { CATEGORY } from '../src/lib/keys';

describe('category key single source', () => {
  const all = Object.values(CATEGORY);

  it('has unique keys', () => {
    expect(new Set(all).size).toBe(all.length);
  });

  it('is matched by PRESET_CATEGORIES', () => {
    expect(PRESET_CATEGORIES.map(category => category.key).sort()).toEqual([...all].sort());
  });

  it('is matched by CARD_MODULES', () => {
    expect(CARD_MODULES.map(module => module.key).sort()).toEqual([...all].sort());
  });

  it('is matched by DEFAULT_CATEGORY_ICONS', () => {
    expect(Object.keys(DEFAULT_CATEGORY_ICONS).sort()).toEqual([...all].sort());
  });
});
