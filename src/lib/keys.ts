/**
 * Single source of truth for the stable keys used across the app.
 *
 * `CATEGORY` = `lore_categories.key` / `md_templates.key` (preset categories +
 * skeletons). `CAPABILITY` = `ai_sessions.capability_key` for the built-in
 * non-generator capabilities; generator capabilities reuse `CATEGORY` keys.
 *
 * Intentionally dependency-free so `db/presets.ts`, `db/prompts.ts` and
 * `lib/categoryIcon.ts` can all reference it without creating import cycles.
 */
export const CATEGORY = {
  work: 'work',
  character: 'character',
  place: 'place',
  org: 'org',
  item: 'item',
  world: 'world',
  outline_overall: 'outline_overall',
  outline_volume: 'outline_volume',
  event: 'event',
  narrative_goal: 'narrative_goal',
  narrative_relation: 'narrative_relation',
  narrative_growth: 'narrative_growth',
  narrative_suspense: 'narrative_suspense',
  narrative_world: 'narrative_world',
  narrative_theme: 'narrative_theme',
} as const;

export const CAPABILITY = {
  chat: 'chat',
  polish: 'polish',
  summary: 'summary',
  card: 'card',
  map_work: 'map_work',
  map_character: 'map_character',
  map_outline: 'map_outline',
} as const;

/** Capability output modes (`ai_sessions` / capability `output`). */
export const OUTPUT = {
  text: 'text',
  cards: 'cards',
  cards_question: 'cards_question',
  auto: 'auto',
} as const;
