/**
 * @format
 */

import { CARD_GUIDE_MARKER, CARD_GUIDE_SENTINEL, splitCardModule } from '../src/lib/cardModule';
import { CARD_MODULES, SKELETON_PROMPTS, getCardModule } from '../src/db/prompts';

describe('splitCardModule', () => {
  it('splits template and guide at the marker', () => {
    const raw = `模板正文\n${CARD_GUIDE_MARKER}\n${CARD_GUIDE_SENTINEL}\n指引正文`;
    expect(splitCardModule(raw)).toEqual({
      template: '模板正文',
      guide: `${CARD_GUIDE_SENTINEL}\n指引正文`,
    });
  });

  it('returns all template when there is no marker', () => {
    expect(splitCardModule('  只有模板  ')).toEqual({ template: '只有模板', guide: '' });
  });
});

describe('CARD_MODULES registry', () => {
  it('has one module per skeleton, in the same order', () => {
    expect(CARD_MODULES.map(module => module.key)).toEqual(
      SKELETON_PROMPTS.map(skeleton => skeleton.key),
    );
  });

  it('skeleton bodies are the templates (never include the guide)', () => {
    for (const skeleton of SKELETON_PROMPTS) {
      expect(skeleton.content).not.toContain(CARD_GUIDE_MARKER);
      expect(skeleton.content).not.toContain(CARD_GUIDE_SENTINEL);
    }
  });

  it('every non-empty guide starts with the sentinel', () => {
    for (const module of CARD_MODULES) {
      if (module.guide) {
        expect(module.guide.startsWith(CARD_GUIDE_SENTINEL)).toBe(true);
      }
    }
  });

  it('exposes modules by key', () => {
    expect(getCardModule('work')?.name).toBe('作品');
    expect(getCardModule('nope')).toBeNull();
    expect(getCardModule('character')?.guide.length).toBeGreaterThan(0);
  });
});
