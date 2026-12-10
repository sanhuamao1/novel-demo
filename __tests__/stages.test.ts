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
  readAdoptedEntries,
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
  it('exposes the five-stage flow', () => {
    expect(STAGES.map(stage => stage.key)).toEqual([
      'setup',
      'world',
      'event',
      'overall',
      'volume',
    ]);
  });

  it('① merges work + characters, has no kickoff and is wired', () => {
    expect(STAGES[0].key).toBe('setup');
    expect(STAGES[0].label).toBe('作品·人物');
    expect(STAGES[0].enabled).toBe(true);
    expect(STAGES[0].instruction).toContain('read_template');
    expect(STAGES[0].kickoff).toBeUndefined();
    expect(stageEnabled(STAGES[0])).toBe(true);
  });

  it('② is the world-building stage and is wired', () => {
    expect(STAGES[1].key).toBe('world');
    expect(STAGES[1].label).toBe('世界');
    expect(STAGES[1].enabled).toBe(true);
    expect(STAGES[1].kickoff).toBeDefined();
    expect(stageEnabled(STAGES[1])).toBe(true);
  });

  it('enables ① and ② in this cut', () => {
    expect(STAGES.filter(stageEnabled).map(stage => stage.key)).toEqual(['setup', 'world']);
  });

  it('nextEnabledIndex skips disabled stages', () => {
    expect(nextEnabledIndex(0)).toBe(1);
    expect(nextEnabledIndex(1)).toBeNull();
    expect(nextEnabledIndex(-1)).toBe(0);
  });

  it('② depends on the work and character cards', () => {
    expect(STAGE_DEPS.setup).toEqual([]);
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

  it('keeps ① open until both work and character cards exist', async () => {
    const progress = await deriveStageProgress(makeProgressDb({ work: '正文' }), 'b1');
    expect(progress.stages[0].done).toBe(false);
    expect(progress.currentIndex).toBe(0);
  });

  it('completes ① when work and character cards both exist', async () => {
    const progress = await deriveStageProgress(
      makeProgressDb({ work: '正文', character: '正文' }),
      'b1',
    );
    expect(progress.stages[0].done).toBe(true);
    expect(progress.currentIndex).toBe(1);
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
