import { CARD_MODULES, RULE_TEMPLATES, SKELETON_PROMPTS } from '../src/db/prompts';
import { PRESET_CATEGORIES, SKELETONS, PRESET_VERSION } from '../src/db/presets';
import { splitCardModule } from '../src/lib/cardModule';
import { normalizeCard } from '../src/lib/cards';
import { extractAttributes } from '../src/lib/cardAttributes';
import { fnv1a } from '../src/lib/hash';
import { LEGACY_TEMPLATE_HASHES, seed } from '../src/db/seed';
import type { DB } from '@op-engineering/op-sqlite';
import { executeTool } from '../src/ai/agent/tools/executors';

test('all preset categories have one registered skeleton and separate guides', () => {
  expect(CARD_MODULES).toHaveLength(15);
  expect(new Set(SKELETONS.map(t => t.key)).size).toBe(SKELETONS.length);
  expect(SKELETONS.filter(t => t.kind === 'rule')).toHaveLength(RULE_TEMPLATES.length);
  for (const category of PRESET_CATEGORIES) {
    const prompt = SKELETON_PROMPTS.find(t => t.key === category.key);
    expect(prompt).toBeDefined();
    const { template, guide } = splitCardModule(prompt!.content);
    expect(template).toMatch(/^## /);
    expect(guide.length).toBeGreaterThan(0);
    expect(template).not.toContain('```guide');
    expect(guide).not.toContain('```');
    if (category.placement === 'narrative') {
      expect(template).not.toMatch(/线名|线类型|事件卡|\|/);
      expect(template).toContain('收束条件');
    }
  }
  expect(PRESET_VERSION).toBe(65);
});

test('AI draft cleanup removes guide and indexes the new fields', () => {
  const card = normalizeCard({
    categoryName: '成长线', title: '林舟的成长',
    contentMd: '## 初态\n- 起点认知与行为：回避承诺\n```guide\n内部说明\n```',
  });
  expect(card?.contentMd).not.toContain('内部说明');
  expect(extractAttributes(card!.contentMd, 'narrative_growth')).toEqual({
    起点认知与行为: '回避承诺',
  });
});

test('read_template returns the requested part of the stored template', async () => {
  const prompt = SKELETON_PROMPTS.find(t => t.key === 'narrative_relation')!;
  const db = { execute: async () => ({ rows: [{ name: prompt.name, content: prompt.content }] }) };
  const ctx = { db: db as unknown as DB, bookId: null };
  const parts = splitCardModule(prompt.content);
  const template = JSON.parse(await executeTool('read_template',
    JSON.stringify({ key: prompt.key, part: 'template' }), ctx));
  const guide = JSON.parse(await executeTool('read_template',
    JSON.stringify({ key: prompt.key, part: 'guide' }), ctx));
  expect(template.content).toBe(parts.template);
  expect(guide.content).toBe(parts.guide);
});

test('seed upgrades recognized defaults, preserves edited and custom templates, and is idempotent', async () => {
  const legacy = require('./fixtures/legacyTemplates.json') as { work: string; event: string };
  expect(fnv1a(legacy.work)).toBe(LEGACY_TEMPLATE_HASHES.work[0]);
  expect(fnv1a(legacy.event)).toBe(LEGACY_TEMPLATE_HASHES.event[0]);
  const rows = new Map<string, { id: string; key: string | null; content: string }>([
    ['work', { id: 'w', key: 'work', content: legacy.work }],
    ['event', { id: 'e', key: 'event', content: legacy.event.replace(/\n/g, '\r\n') }],
    ['character', { id: 'c', key: 'character', content: '用户修改的模板' }],
    ['custom', { id: 'x', key: null, content: '用户自定义模板' }],
  ]);
  const execute = jest.fn(async (sql: string, args: unknown[] = []) => {
    if (sql.startsWith('SELECT id, content')) {
      const row = rows.get(String(args[0]));
      return { rows: row ? [row] : [] };
    }
    if (sql.startsWith('UPDATE md_templates')) {
      const row = Array.from(rows.values()).find(r => r.id === args[2]);
      if (row && row.content === args[3]) row.content = String(args[0]);
    }
    if (sql.includes('INSERT INTO md_templates')) {
      rows.set(String(args[1]), { id: String(args[0]), key: String(args[1]), content: String(args[4]) });
    }
    return { rows: [] };
  });
  await seed({ execute } as unknown as DB);
  expect(rows.get('work')?.content).toBe(SKELETONS.find(t => t.key === 'work')?.content);
  expect(rows.get('event')?.content).toBe(SKELETONS.find(t => t.key === 'event')?.content);
  expect(rows.get('character')?.content).toBe('用户修改的模板');
  expect(rows.get('custom')?.content).toBe('用户自定义模板');
  const count = rows.size;
  await seed({ execute } as unknown as DB);
  expect(rows.size).toBe(count);
});
