/**
 * @format
 */

import { GUIDE_FENCE, splitCardModule } from '../src/lib/cardModule';
import { CARD_MODULES, SKELETON_PROMPTS, getCardModule } from '../src/db/prompts';

describe('splitCardModule', () => {
  it('splits template and guide at the ```guide fence', () => {
    const raw = `模板正文\n${GUIDE_FENCE}\n指引正文\n\`\`\``;
    expect(splitCardModule(raw)).toEqual({
      template: '模板正文',
      guide: '指引正文',
    });
  });

  it('returns all template when there is no fence', () => {
    expect(splitCardModule('  只有模板  ')).toEqual({ template: '只有模板', guide: '' });
  });

  it('treats an unclosed guide fence as running to the end', () => {
    const raw = `模板正文\n${GUIDE_FENCE}\n指引正文`;
    expect(splitCardModule(raw)).toEqual({ template: '模板正文', guide: '指引正文' });
  });
});

describe('CARD_MODULES registry', () => {
  it('has one module per skeleton, in the same order', () => {
    expect(CARD_MODULES.map(module => module.key)).toEqual(
      SKELETON_PROMPTS.map(skeleton => skeleton.key),
    );
  });

  it('skeleton bodies include the guide block so read_template returns it', () => {
    for (const skeleton of SKELETON_PROMPTS) {
      const module = getCardModule(skeleton.key);
      if (module?.guide) {
        expect(skeleton.content).toContain(GUIDE_FENCE);
        expect(skeleton.content).toContain(module.guide);
      } else {
        expect(skeleton.content).not.toContain(GUIDE_FENCE);
      }
    }
  });

  it('loads guides from the .md files', () => {
    expect(getCardModule('character')?.guide).toContain('内容深度控制');
    expect(getCardModule('work')?.guide).toContain('【模板定位】');
    expect(getCardModule('outline_overall')?.guide).toContain('对齐作品卡');
    expect(getCardModule('world')?.guide).toContain('【任务目标】');
    expect(getCardModule('place')?.guide).toContain('地点卡');
    expect(getCardModule('org')?.guide).toContain('生成组织卡');
  });

  it('exposes modules by key', () => {
    expect(getCardModule('work')?.name).toBe('作品');
    expect(getCardModule('nope')).toBeNull();
    expect(getCardModule('character')?.guide.length).toBeGreaterThan(0);
  });
});
