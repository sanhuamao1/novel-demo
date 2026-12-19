/**
 * @format
 */

import type { DB } from '@op-engineering/op-sqlite';
import {
  STAGES,
  STAGE_DEPS,
  appendSessionAdoptedRefs,
  collectAdoptedCards,
  deriveStageProgress,
  hasWorkCard,
  markCardAdopted,
  nextEnabledIndex,
  normalizeStageKey,
  readAdoptedEntries,
  resolveLandingView,
  stageDepsChanged,
  stageEnabled,
} from '../src/lib/stages';
import { parseSessionConfig } from '../src/lib/sessionConfig';
import type { ParsedCard } from '../src/lib/cards';

type FakeRow = Record<string, unknown>;
type Handler = (sql: string, params: unknown[]) => FakeRow[];

function makeDb(handler: Handler): DB {
  return {
    execute: (sql: string, params: unknown[] = []) =>
      Promise.resolve({ rows: handler(sql, params) }),
  } as unknown as DB;
}

describe('stage wiring', () => {
  it('exposes the split creative flow', () => {
    expect(STAGES.map(stage => stage.key)).toEqual([
      'idea',
      'work',
      'character',
      'world',
      'event',
      'overall',
      'volume',
    ]);
  });

  it('starts with the inspiration stage', () => {
    expect(STAGES[0].key).toBe('idea');
    expect(STAGES[0].label).toBe('灵感');
    expect(STAGES[0].enabled).toBe(true);
    expect(STAGES[0].kickoff).toBeUndefined();
    expect(stageEnabled(STAGES[0])).toBe(true);
  });

  it('作品 only generates the work card', () => {
    expect(STAGES[1].key).toBe('work');
    expect(STAGES[1].label).toBe('作品');
    expect(STAGES[1].enabled).toBe(true);
    expect(STAGES[1].instruction).toContain('read_template');
    expect(STAGES[1].instruction).toContain('只产出作品卡');
    expect(stageEnabled(STAGES[1])).toBe(true);
  });

  it('人物 is a separate stage based on the work card', () => {
    expect(STAGES[2].key).toBe('character');
    expect(STAGES[2].label).toBe('人物');
    expect(STAGES[2].enabled).toBe(true);
    expect(STAGES[2].instruction).toContain('character');
    expect(STAGES[2].kickoff).toBeDefined();
    expect(stageEnabled(STAGES[2])).toBe(true);
  });

  it('世界 is the world-building stage and is wired', () => {
    expect(STAGES[3].key).toBe('world');
    expect(STAGES[3].label).toBe('世界');
    expect(STAGES[3].enabled).toBe(true);
    expect(STAGES[3].kickoff).toBeDefined();
    expect(stageEnabled(STAGES[3])).toBe(true);
  });

  it('总纲 is based on upstream cards and is wired', () => {
    expect(STAGES[5].key).toBe('overall');
    expect(STAGES[5].label).toBe('总纲');
    expect(STAGES[5].enabled).toBe(true);
    expect(STAGES[5].instruction).toContain('outline_overall');
    expect(STAGES[5].kickoff).toBeDefined();
  });

  it('enables 灵感 / 作品 / 人物 / 世界 / 总纲 in this cut', () => {
    expect(STAGES.filter(stageEnabled).map(stage => stage.key)).toEqual([
      'idea',
      'work',
      'character',
      'world',
      'overall',
    ]);
  });

  it('nextEnabledIndex skips disabled stages', () => {
    expect(nextEnabledIndex(0)).toBe(1);
    expect(nextEnabledIndex(1)).toBe(2);
    expect(nextEnabledIndex(2)).toBe(3);
    expect(nextEnabledIndex(3)).toBe(5);
    expect(nextEnabledIndex(4)).toBe(5);
    expect(nextEnabledIndex(5)).toBeNull();
    expect(nextEnabledIndex(-1)).toBe(0);
  });

  it('normalizes the retired setup stage key', () => {
    expect(normalizeStageKey('setup')).toBe('work');
    expect(normalizeStageKey('idea')).toBe('idea');
    expect(normalizeStageKey(null)).toBe('');
  });

  it('人物 depends on the work card; 世界 depends on work and characters', () => {
    expect(STAGE_DEPS.idea).toEqual([]);
    expect(STAGE_DEPS.work).toEqual([]);
    expect(STAGE_DEPS.character.map(dep => dep.categoryKey)).toEqual(['work']);
    expect(STAGE_DEPS.world.map(dep => dep.categoryKey)).toEqual(['work', 'character']);
  });

  it('④ depends on work + world + all characters + events', () => {
    expect(STAGE_DEPS.overall.map(dep => dep.categoryKey)).toEqual([
      'work',
      'character',
      'world',
      'event',
    ]);
    const characterDep = STAGE_DEPS.overall.find(dep => dep.categoryKey === 'character');
    expect(characterDep?.filter).toBeUndefined();
  });
});

describe('deriveStageProgress', () => {
  const makeProgressDb = (filled: Record<string, string>) =>
    makeDb((sql: string) => {
      if (!sql.includes('lore_categories')) {
        return [];
      }
      return Object.entries(filled).map(([key, content_md]) => ({ key, content_md }));
    });

  it('starts at 灵感 for a book without a work card', async () => {
    const progress = await deriveStageProgress(makeProgressDb({}), 'b1');
    expect(progress.stages[0].done).toBe(false);
    expect(progress.stages[1].done).toBe(false);
    expect(progress.currentIndex).toBe(0);
  });

  it('marks 灵感 done (but not 作品) once an idea/work session has a turn', async () => {
    const db = makeDb(sql => {
      if (sql.includes('lore_categories')) {
        return [];
      }
      if (sql.includes('ai_sessions')) {
        return [{ n: 1 }];
      }
      return [];
    });
    const progress = await deriveStageProgress(db, 'b1');
    expect(progress.stages[0].done).toBe(true);
    expect(progress.stages[1].done).toBe(false);
    expect(progress.currentIndex).toBe(1);
  });

  it('marks 灵感 and 作品 done once the work card exists', async () => {
    const progress = await deriveStageProgress(makeProgressDb({ work: '正文' }), 'b1');
    expect(progress.stages[0].done).toBe(true);
    expect(progress.stages[1].done).toBe(true);
    expect(progress.stages[2].done).toBe(false);
    expect(progress.currentIndex).toBe(2);
  });

  it('marks 人物 done once character cards exist and moves to 世界', async () => {
    const progress = await deriveStageProgress(
      makeProgressDb({ work: '正文', character: '正文' }),
      'b1',
    );
    expect(progress.stages[2].done).toBe(true);
    expect(progress.currentIndex).toBe(3);
  });
});

describe('resolveLandingView', () => {
  const progressWith = (filled: Record<string, string>) =>
    deriveStageProgress(
      makeDb((sql: string) => {
        if (!sql.includes('lore_categories')) {
          return [];
        }
        return Object.entries(filled).map(([key, content_md]) => ({ key, content_md }));
      }),
      'b1',
    );

  it('starts at 灵感 for a book without a work card regardless of saved stage', async () => {
    const progress = await progressWith({});
    expect(resolveLandingView(progress, 'character')).toBe(1);
    expect(resolveLandingView(progress, '')).toBe(1);
  });

  it('moves to 作品 once 灵感 is done without a work card', async () => {
    const db = makeDb(sql => {
      if (sql.includes('lore_categories')) {
        return [];
      }
      if (sql.includes('ai_sessions')) {
        return [{ n: 1 }];
      }
      return [];
    });
    const progress = await deriveStageProgress(db, 'b1');
    expect(resolveLandingView(progress, 'idea')).toBe(2);
    expect(resolveLandingView(progress, '')).toBe(2);
  });

  it('leaves a saved 灵感 once the work card exists', async () => {
    const progress = await progressWith({ work: '正文' });
    expect(resolveLandingView(progress, 'idea')).toBe(3);
    expect(resolveLandingView(progress, '')).toBe(3);
  });

  it('keeps another valid saved stage as-is', async () => {
    const progress = await progressWith({ work: '正文' });
    expect(resolveLandingView(progress, 'world')).toBe(4);
    expect(resolveLandingView(progress, 'character')).toBe(3);
  });

  it('falls back to default chat when every enabled stage is done', async () => {
    const progress = await progressWith({
      work: '正文',
      character: '正文',
      world: '正文',
      outline_overall: '正文',
    });
    expect(resolveLandingView(progress, 'idea')).toBe(0);
  });
});

describe('stageDepsChanged', () => {
  const db = makeDb((sql, params) => {
    const key = String(params[1]);
    if (key === 'work') {
      return [{ content_md: '- 简介：旧简介', updated_at: 200 }];
    }
    if (key === 'character') {
      return [
        { content_md: '- 角色类型：主角', updated_at: 150 },
        // Any character (主/配/反) feeds the 总纲 stage, so its edits count.
        { content_md: '- 角色类型：配角', updated_at: 999 },
      ];
    }
    return [];
  });

  it('is a no-op when nothing was generated yet', async () => {
    expect(await stageDepsChanged(db, 'b1', 'overall', 0)).toBe(false);
  });

  it('detects upstream edits after generation', async () => {
    expect(await stageDepsChanged(db, 'b1', 'overall', 100)).toBe(true);
  });

  it('counts a later-edited supporting character too', async () => {
    // Latest relevant update is 999 (配角), which now counts.
    expect(await stageDepsChanged(db, 'b1', 'overall', 250)).toBe(true);
  });
});

describe('per-card adoption', () => {
  const card = (categoryName: string, title: string, contentMd = '正文'): ParsedCard => ({
    categoryName,
    title,
    contentMd,
  });

  it('readAdoptedEntries tolerates empty / legacy meta', () => {
    expect(readAdoptedEntries(null)).toEqual([]);
    expect(readAdoptedEntries('{}')).toEqual([]);
    expect(readAdoptedEntries('{"adopted":true}')).toEqual([]);
  });

  it('markCardAdopted records indices and bodies, replacing same index', async () => {
    const messages: Record<string, string> = { m1: '{}' };
    const execute = (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('SELECT meta_json')) {
        return Promise.resolve({ rows: [{ meta_json: messages[String(params[0])] ?? '{}' }] });
      }
      if (sql.startsWith('UPDATE ai_messages')) {
        messages[String(params[1])] = String(params[0]);
      }
      return Promise.resolve({ rows: [] });
    };
    const db = {
      execute,
      transaction: (fn: (tx: { execute: typeof execute }) => Promise<void>) =>
        fn({ execute }),
    } as unknown as DB;

    await markCardAdopted(db, 'm1', 0, card('作品', '残魂逆旅'));
    await markCardAdopted(db, 'm1', 1, card('人物', '林烬'));
    // Re-adopt index 0 with edited body.
    await markCardAdopted(db, 'm1', 0, card('作品', '残魂逆旅', '改后正文'));

    const entries = readAdoptedEntries(messages.m1);
    expect(entries.map(e => e.index).sort()).toEqual([0, 1]);
    const work = entries.find(e => e.index === 0);
    expect(work?.card.contentMd).toBe('改后正文');
  });

  it('collectAdoptedCards de-dupes by 分类:标题 (later wins) and exposes work card', async () => {
    const rows = [
      {
        meta_json: JSON.stringify({
          adoptedEntries: [{ index: 0, card: card('作品', '残魂逆旅', '旧正文') }],
        }),
      },
      {
        meta_json: JSON.stringify({
          adoptedEntries: [
            { index: 0, card: card('作品', '残魂逆旅', '新正文') },
            { index: 1, card: card('人物', '林烬') },
          ],
        }),
      },
    ];
    const db = {
      execute: () => Promise.resolve({ rows }),
    } as unknown as DB;

    const cards = await collectAdoptedCards(db, 's1');
    const titles = cards.map(c => c.title).sort();
    expect(titles).toEqual(['残魂逆旅', '林烬'].sort());
    const work = cards.find(c => c.categoryName === '作品');
    expect(work?.contentMd).toBe('新正文');
    expect(hasWorkCard(cards)).toBe(true);
  });
});

describe('appendSessionAdoptedRefs', () => {
  function makeSessionDb(initialConfig: string) {
    let config = initialConfig;
    const execute = (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('SELECT * FROM ai_sessions')) {
        return Promise.resolve({ rows: [{ id: 's1', config_json: config }] });
      }
      if (sql.startsWith('UPDATE ai_sessions')) {
        config = String(params[0]);
      }
      return Promise.resolve({ rows: [] });
    };
    return { db: { execute } as unknown as DB, config: () => config };
  }

  it('merges adopted refs into the session config, de-duplicated', async () => {
    const { db, config } = makeSessionDb(
      JSON.stringify({
        attachments: [],
        instruction: '',
        adoptedRefs: [{ kind: 'card', id: 'c1' }],
      }),
    );
    await appendSessionAdoptedRefs(db, 's1', [
      { kind: 'card', id: 'c1' },
      { kind: 'card', id: 'c2' },
    ]);
    expect(parseSessionConfig(config()).adoptedRefs).toEqual([
      { kind: 'card', id: 'c1' },
      { kind: 'card', id: 'c2' },
    ]);
  });

  it('does not write when there are no refs', async () => {
    const initial = JSON.stringify({ attachments: [], instruction: '' });
    const { db, config } = makeSessionDb(initial);
    await appendSessionAdoptedRefs(db, 's1', []);
    expect(config()).toBe(initial);
  });
});
