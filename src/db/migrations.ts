import type { DB } from '@op-engineering/op-sqlite';
import { makeId } from '../lib/id';
import type { RelationDirection } from './types';
import { migrateNarrative } from './narrativeSchema';

/**
 * v1 full DDL (TECH §5.1). The statements are ordered so foreign keys always
 * reference an already-created table. `db.execute` runs multiple statements.
 */
const INITIAL_SCHEMA = `
CREATE TABLE books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'writing',
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE chapters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  word_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  summary_at INTEGER,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_chapters_book ON chapters(book_id, sort);

CREATE TABLE chapter_snapshots (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  trigger TEXT NOT NULL,
  note TEXT,
  locked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_snap_chapter ON chapter_snapshots(chapter_id, created_at DESC);
CREATE INDEX idx_snap_hash ON chapter_snapshots(chapter_id, content_hash);

CREATE TABLE md_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'skeleton',
  content TEXT NOT NULL DEFAULT '',
  is_preset INTEGER NOT NULL DEFAULT 0,
  builtin_key TEXT,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE ai_configs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,
  temperature REAL NOT NULL DEFAULT 0.8,
  max_tokens INTEGER NOT NULL DEFAULT 8192,
  extra_json TEXT NOT NULL DEFAULT '{}',
  is_default INTEGER NOT NULL DEFAULT 0,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE scenes (
  id TEXT PRIMARY KEY,
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'chat',
  output_kind TEXT NOT NULL DEFAULT 'text',
  system_prompt TEXT NOT NULL DEFAULT '',
  switches TEXT NOT NULL DEFAULT '{}',
  ai_config_id TEXT REFERENCES ai_configs(id) ON DELETE SET NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0,
  target_category_id TEXT REFERENCES lore_categories(id) ON DELETE SET NULL,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE lore_categories (
  id TEXT PRIMARY KEY,
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '',
  placement TEXT NOT NULL DEFAULT 'lore',
  view TEXT NOT NULL DEFAULT 'card',
  enable_relation INTEGER NOT NULL DEFAULT 0,
  rel_forward INTEGER NOT NULL DEFAULT 0,
  rel_both INTEGER NOT NULL DEFAULT 0,
  rel_desc INTEGER NOT NULL DEFAULT 0,
  relations_text TEXT NOT NULL DEFAULT '',
  graph_layout_json TEXT NOT NULL DEFAULT '{}',
  is_preset INTEGER NOT NULL DEFAULT 0,
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_categories_book ON lore_categories(book_id, placement, sort);

CREATE TABLE lore_items (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES lore_categories(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL DEFAULT '',
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_items_book_cat ON lore_items(book_id, category_id, sort);
CREATE INDEX idx_items_title ON lore_items(book_id, title);

CREATE TABLE scene_templates (
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL REFERENCES md_templates(id) ON DELETE CASCADE,
  sort REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (scene_id, template_id)
);

CREATE TABLE scene_cards (
  scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
  sort REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (scene_id, item_id)
);

CREATE TABLE ai_sessions (
  id TEXT PRIMARY KEY,
  book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
  scene_id TEXT REFERENCES scenes(id) ON DELETE SET NULL,
  ai_config_id TEXT REFERENCES ai_configs(id) ON DELETE SET NULL,
  anchor_type TEXT NOT NULL DEFAULT 'book',
  anchor_id TEXT,
  title TEXT NOT NULL,
  system_snapshot TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  draft TEXT NOT NULL DEFAULT '',
  turn_count INTEGER NOT NULL DEFAULT 0,
  last_message_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_book ON ai_sessions(book_id, pinned DESC, last_message_at DESC);
CREATE INDEX idx_sessions_empty ON ai_sessions(book_id, turn_count);

CREATE TABLE ai_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done',
  context_json TEXT,
  meta_json TEXT NOT NULL DEFAULT '{}',
  sort REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_messages_session ON ai_messages(session_id, sort);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/**
 * Index i corresponds to DB version i + 1 (`user_version`).
 */
export const migrations: ((db: DB) => Promise<void>)[] = [
  async (db: DB) => {
    await db.execute(INITIAL_SCHEMA);
  },
  // v2: decouple the "new card prefill template" from AI scenes. A category now
  // owns its prefill skeleton directly; scenes keep serving AI generation only.
  async (db: DB) => {
    await db.execute(
      'ALTER TABLE lore_categories ADD COLUMN card_template_id TEXT REFERENCES md_templates(id) ON DELETE SET NULL',
    );
  },
  // v3: a config row now represents a *provider* with several selectable
  // models. `models_json` holds the model list; `model` stays the default.
  // Sessions gain a per-session `model` (falls back to the provider default).
  async (db: DB) => {
    await db.execute("ALTER TABLE ai_configs ADD COLUMN models_json TEXT NOT NULL DEFAULT '[]'");
    await db.execute(
      `UPDATE ai_configs
          SET models_json = '["' || replace(model, '"', '\\"') || '"]'
        WHERE models_json = '[]' AND model <> ''`,
    );
    await db.execute('ALTER TABLE ai_sessions ADD COLUMN model TEXT');
  },
  // v4: drop the "default config" concept. The provider to use is remembered
  // in `app_settings` (last used), not flagged with `is_default`.
  async (db: DB) => {
    await db.execute('ALTER TABLE ai_configs DROP COLUMN is_default');
  },
  // v5 (M7.5): scenes own their output template and can override the provider
  // model/parameters. Legacy `output_kind` and the scene_templates/scene_cards
  // tables stay in the schema but are no longer read.
  async (db: DB) => {
    await db.execute(
      'ALTER TABLE scenes ADD COLUMN output_template_id TEXT REFERENCES md_templates(id) ON DELETE SET NULL',
    );
    await db.execute(
      "ALTER TABLE scenes ADD COLUMN scene_model_json TEXT NOT NULL DEFAULT '{}'",
    );
  },
  // v6: split the overloaded `type` into `group` (placement: menu/card/idea)
  // and `run_mode` (executor: polish/summary/cards). Dev-stage: presets are
  // re-seeded from scratch, so no data backfill is performed here.
  async (db: DB) => {
    await db.execute(`ALTER TABLE scenes ADD COLUMN "group" TEXT NOT NULL DEFAULT 'menu'`);
    await db.execute(
      "ALTER TABLE scenes ADD COLUMN run_mode TEXT NOT NULL DEFAULT 'polish'",
    );
    await db.execute('ALTER TABLE scenes DROP COLUMN type');
  },
  // v7: presets are identified by their deterministic id (`preset_tpl_<key>`),
  // so the redundant `builtin_key` column on templates is no longer needed.
  async (db: DB) => {
    await db.execute('ALTER TABLE md_templates DROP COLUMN builtin_key');
  },
  // v8: collapse the scene model into a single `role` enum (see lib/sceneRole.ts)
  // and drop the now-dead columns. A category owns its card-generator scene via
  // `card_gen_scene_id` (previously scenes.target_category_id). Dev-stage: presets
  // are re-seeded, so no data backfill is performed here.
  async (db: DB) => {
    await db.execute("ALTER TABLE scenes ADD COLUMN role TEXT NOT NULL DEFAULT 'polish'");
    await db.execute('ALTER TABLE scenes DROP COLUMN "group"');
    await db.execute('ALTER TABLE scenes DROP COLUMN run_mode');
    await db.execute('ALTER TABLE scenes DROP COLUMN output_template_id');
    await db.execute('ALTER TABLE scenes DROP COLUMN target_category_id');
    await db.execute('ALTER TABLE scenes DROP COLUMN output_kind');
    await db.execute('ALTER TABLE scenes DROP COLUMN ai_config_id');
    await db.execute('ALTER TABLE scenes DROP COLUMN switches');
    await db.execute(
      'ALTER TABLE lore_categories ADD COLUMN card_gen_scene_id TEXT REFERENCES scenes(id) ON DELETE SET NULL',
    );
  },
  // v9: a scene declares which runtime context it wants injected into its
  // system prompt ("前置环境"): `'chapter'` (the current chapter) and/or
  // document-category ids (作品/世界观/自定义文档). Stored as a JSON string
  // array of keys. See lib/sceneContexts.ts. Dev-stage: re-seeded, no backfill.
  async (db: DB) => {
    await db.execute("ALTER TABLE scenes ADD COLUMN context_json TEXT NOT NULL DEFAULT '[]'");
  },
  // v10: categories get a stable `preset_key` (replacing the ambiguous
  // `is_preset` flag) so the app can locate presets by identity, not name.
  // Chapters gain `volume_id` linking them to a 篇纲 outline card (1:N); the
  // card itself stays a generic `lore_items` row. Deleting the card drops the
  // link (SET NULL) without touching the chapter. Dev-stage: re-seeded.
  async (db: DB) => {
    await db.execute('ALTER TABLE lore_categories ADD COLUMN preset_key TEXT');
    await db.execute('ALTER TABLE lore_categories DROP COLUMN is_preset');
    await db.execute(
      'ALTER TABLE chapters ADD COLUMN volume_id TEXT REFERENCES lore_items(id) ON DELETE SET NULL',
    );
  },
  // v11: replace `scenes` with code-defined capabilities + book-scoped
  // `presets`, and unify identity to `id` (random) + `key` (stable).
  // Dev-stage: rebuild the affected tables (business data is wiped by the
  // PRESET_VERSION sync runner afterwards).
  async (db: DB) => {
    await db.execute('PRAGMA foreign_keys = OFF');
    await db.execute('DROP TABLE IF EXISTS ai_messages');
    await db.execute('DROP TABLE IF EXISTS ai_sessions');
    await db.execute('DROP TABLE IF EXISTS scene_cards');
    await db.execute('DROP TABLE IF EXISTS scene_templates');
    await db.execute('DROP TABLE IF EXISTS scenes');
    await db.execute('DROP TABLE IF EXISTS lore_items');
    await db.execute('DROP TABLE IF EXISTS lore_categories');
    await db.execute('DROP TABLE IF EXISTS md_templates');

    await db.execute(`
      CREATE TABLE md_templates (
        id TEXT PRIMARY KEY,
        key TEXT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'skeleton',
        content TEXT NOT NULL DEFAULT '',
        sort REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX idx_templates_key ON md_templates(key) WHERE key IS NOT NULL;

      CREATE TABLE lore_categories (
        id TEXT PRIMARY KEY,
        book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT '',
        placement TEXT NOT NULL DEFAULT 'lore',
        view TEXT NOT NULL DEFAULT 'card',
        enable_relation INTEGER NOT NULL DEFAULT 0,
        rel_forward INTEGER NOT NULL DEFAULT 0,
        rel_both INTEGER NOT NULL DEFAULT 0,
        rel_desc INTEGER NOT NULL DEFAULT 0,
        relations_text TEXT NOT NULL DEFAULT '',
        graph_layout_json TEXT NOT NULL DEFAULT '{}',
        card_template_id TEXT REFERENCES md_templates(id) ON DELETE SET NULL,
        card_gen_capability TEXT,
        card_gen_preset_id TEXT,
        key TEXT,
        sort REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_categories_book ON lore_categories(book_id, placement, sort);
      CREATE UNIQUE INDEX idx_categories_key ON lore_categories(book_id, key) WHERE key IS NOT NULL;

      CREATE TABLE lore_items (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        category_id TEXT NOT NULL REFERENCES lore_categories(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content_md TEXT NOT NULL DEFAULT '',
        sort REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_items_book_cat ON lore_items(book_id, category_id, sort);
      CREATE INDEX idx_items_title ON lore_items(book_id, title);

      CREATE TABLE presets (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        icon TEXT NOT NULL DEFAULT '',
        capability_key TEXT NOT NULL,
        instruction TEXT NOT NULL DEFAULT '',
        attachments_json TEXT NOT NULL DEFAULT '[]',
        snippet_ids_json TEXT NOT NULL DEFAULT '[]',
        model_json TEXT NOT NULL DEFAULT '{}',
        sort REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_presets_book ON presets(book_id, sort);

      CREATE TABLE prompt_snippets (
        id TEXT PRIMARY KEY,
        book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        sort REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_snippets_book ON prompt_snippets(book_id, sort);

      CREATE TABLE ai_sessions (
        id TEXT PRIMARY KEY,
        book_id TEXT REFERENCES books(id) ON DELETE CASCADE,
        capability_key TEXT NOT NULL DEFAULT 'chat',
        preset_id TEXT REFERENCES presets(id) ON DELETE SET NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        ai_config_id TEXT REFERENCES ai_configs(id) ON DELETE SET NULL,
        model TEXT,
        title TEXT NOT NULL,
        system_snapshot TEXT,
        pinned INTEGER NOT NULL DEFAULT 0,
        unread INTEGER NOT NULL DEFAULT 0,
        draft TEXT NOT NULL DEFAULT '',
        turn_count INTEGER NOT NULL DEFAULT 0,
        last_message_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_sessions_book ON ai_sessions(book_id, pinned DESC, last_message_at DESC);
      CREATE INDEX idx_sessions_empty ON ai_sessions(book_id, turn_count);

      CREATE TABLE ai_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'done',
        context_json TEXT,
        meta_json TEXT NOT NULL DEFAULT '{}',
        sort REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_messages_session ON ai_messages(session_id, sort);
    `);
    await db.execute('PRAGMA foreign_keys = ON');
  },
  // v12: the old 2048 default truncated long structured replies (e.g. the
  // 灵感起书 blueprint JSON) mid-object. Raise the provider default; only
  // configs still on the old default are bumped so custom values are kept.
  // AI configs survive the preset wipe, so this must run as a real migration.
  async (db: DB) => {
    await db.execute('UPDATE ai_configs SET max_tokens = 8192 WHERE max_tokens = 2048');
  },
  // v13: lore cards can be pinned to the top of their category's list. Purely
  // a display-order flag; existing rows default to unpinned.
  async (db: DB) => {
    await db.execute('ALTER TABLE lore_items ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
  },
  // v14: drop the unused quick-prompt snippets feature. Snippets had no create
  // UI and their ids were never used at request time. A PRESET_VERSION bump
  // also wipes/re-seeds business data after this DDL runs.
  async (db: DB) => {
    await db.execute('DROP TABLE IF EXISTS prompt_snippets');
    await db.execute('ALTER TABLE presets DROP COLUMN snippet_ids_json');
  },
  // v15: relations gain an `own` (归属 / containment) type. Category-level
  // opt-in flag, default off so existing categories keep their behavior.
  async (db: DB) => {
    await db.execute(
      'ALTER TABLE lore_categories ADD COLUMN rel_own INTEGER NOT NULL DEFAULT 0',
    );
  },
  // v16: double every provider's stored output ceiling so long structured
  // replies (e.g. the full book-idea blueprint) are less likely to be truncated.
  async (db: DB) => {
    await db.execute('UPDATE ai_configs SET max_tokens = max_tokens * 2');
  },
  // v17: revert v16. Doubling exceeded the provider's accepted ceiling and made
  // requests fail with HTTP 400. Halve back to the original configured value.
  async (db: DB) => {
    await db.execute('UPDATE ai_configs SET max_tokens = max_tokens / 2');
  },
  // v18: record when a session's content was first generated. The 导向 stage
  // flow compares upstream cards' `updated_at` against this to warn that a
  // downstream conversation is stale. 0 = never generated.
  async (db: DB) => {
    await db.execute('ALTER TABLE ai_sessions ADD COLUMN baseline_at INTEGER NOT NULL DEFAULT 0');
  },
  // v19: drop the per-category generator binding. Card generation is now a
  // single generic capability parametrised by the category's bound template, so
  // these two columns are no longer read. A PRESET_VERSION bump wipes/re-seeds
  // business data after this DDL runs.
  async (db: DB) => {
    await db.execute('ALTER TABLE lore_categories DROP COLUMN card_gen_capability');
    await db.execute('ALTER TABLE lore_categories DROP COLUMN card_gen_preset_id');
  },
  // v20: 章纲 stops being an outline card category and becomes a field on the
  // chapter itself (`outline`). The old `revise` status is folded into `draft`
  // (status is now pending / draft / done). A PRESET_VERSION bump wipes/re-seeds
  // business data after this DDL runs, so the legacy `outline_chapter` category
  // simply disappears on reseed.
  async (db: DB) => {
    await db.execute("ALTER TABLE chapters ADD COLUMN outline TEXT NOT NULL DEFAULT ''");
    await db.execute("UPDATE chapters SET status = 'draft' WHERE status = 'revise'");
  },
  // v21: agent conversation. AI turns now run as a read-only tool loop; the
  // intermediate steps (reasoning + tool calls) are persisted separately in
  // `ai_traces` for display only and are NEVER fed back as chat history. The
  // thinking toggle moved from provider/preset config to a single AI-Tab
  // switch, so any leftover `thinking` / `reasoning_effort` body fields are
  // stripped here (these tables survive the PRESET_VERSION wipe).
  async (db: DB) => {
    await db.execute(`
      CREATE TABLE ai_traces (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
        message_id TEXT,
        step_index INTEGER NOT NULL DEFAULT 0,
        kind TEXT NOT NULL,
        tool TEXT,
        args_json TEXT,
        result_digest TEXT,
        status TEXT NOT NULL DEFAULT 'done',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_traces_message ON ai_traces(message_id, step_index);
      CREATE INDEX idx_traces_session ON ai_traces(session_id, created_at);
    `);
    await stripThinkingFields(db);
  },
  // v22: 导向 stages become plain tagged sessions instead of a "capability".
  // `stage_key` marks a stage conversation (`'setup'|'world'|…`); NULL = a normal
  // chat. Stage sessions carry their own instruction and are hidden from the
  // regular conversation list. `capability_key` stays but is always 'chat'.
  async (db: DB) => {
    await db.execute('ALTER TABLE ai_sessions ADD COLUMN stage_key TEXT');
  },
  // v23: card-level alias list + confirmed body mentions. `content_mentions`
  // stores the user-confirmed recognition results (text -> card) for card and
  // chapter bodies; it is rebuilt from scratch whenever the user re-runs
  // recognition and confirmed.
  async (db: DB) => {
    await db.execute(
      "ALTER TABLE lore_items ADD COLUMN aliases_json TEXT NOT NULL DEFAULT '[]'",
    );
    await db.execute(`
      CREATE TABLE content_mentions (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        target_item_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
        mention_text TEXT NOT NULL,
        occurrence_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (source_type, source_id, target_item_id, mention_text)
      );
      CREATE INDEX idx_mentions_source ON content_mentions(source_type, source_id);
      CREATE INDEX idx_mentions_target ON content_mentions(target_item_id);
      CREATE INDEX idx_mentions_book ON content_mentions(book_id);
    `);
  },
  // v24: list queries filter by category_id / volume_id without a leading
  // book_id predicate; index those paths directly so lists don't scan the table.
  async (db: DB) => {
    await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_items_category
        ON lore_items(category_id, pinned DESC, sort ASC, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_chapters_volume
        ON chapters(volume_id);
    `);
  },
  // v25: 导向阶段拆分：原 `setup`（作品·人物）拆为「作品」+「人物」，并在前面
  // 增加「灵感」。旧会话与记住的阶段键统一迁移到 `work`。
  async (db: DB) => {
    await db.execute("UPDATE ai_sessions SET stage_key = 'work' WHERE stage_key = 'setup'");
    await db.execute(
      "UPDATE app_settings SET value = 'work' WHERE key = 'aiTabStage' AND value = 'setup'",
    );
  },
  // v26: structured relations replace the category-level `relations_text`
  // system, and dedicated event/narrative link tables are introduced. Legacy
  // relations are migrated first; the old category columns are dropped last.
  async (db: DB) => {
    await db.transaction(async tx => {
      await tx.execute(`
        CREATE TABLE lore_relations (
          id TEXT PRIMARY KEY,
          source_item_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          target_item_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          direction TEXT NOT NULL CHECK (direction IN ('directed', 'bidirectional', 'undirected')),
          description TEXT NOT NULL DEFAULT '',
          note TEXT,
          sort REAL NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          CHECK (source_item_id <> target_item_id)
        );
        CREATE INDEX idx_relations_source ON lore_relations(source_item_id, sort);
        CREATE INDEX idx_relations_target ON lore_relations(target_item_id, sort);

        CREATE TABLE event_places (
          event_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          place_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          PRIMARY KEY (event_id, place_id)
        );
        CREATE INDEX idx_event_places_place ON event_places(place_id);

        CREATE TABLE event_participants (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          character_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          role TEXT NOT NULL DEFAULT '',
          sort REAL NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(event_id, character_id)
        );
        CREATE INDEX idx_event_participants_character ON event_participants(character_id);

        CREATE TABLE event_chapters (
          event_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
          PRIMARY KEY (event_id, chapter_id)
        );
        CREATE INDEX idx_event_chapters_chapter ON event_chapters(chapter_id);

        CREATE TABLE narrative_beats (
          id TEXT PRIMARY KEY,
          line_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          event_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          sort REAL NOT NULL DEFAULT 0,
          change_type TEXT NOT NULL DEFAULT '',
          change_description TEXT NOT NULL DEFAULT '',
          impact TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX idx_narrative_beats_line ON narrative_beats(line_id, sort);
        CREATE INDEX idx_narrative_beats_event ON narrative_beats(event_id);

        CREATE TABLE chapter_characters (
          chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
          character_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
          way TEXT NOT NULL CHECK (way IN ('actual', 'mentioned', 'flashback', 'other')),
          PRIMARY KEY (chapter_id, character_id)
        );
        CREATE INDEX idx_chapter_characters_character ON chapter_characters(character_id);
      `);

      await migrateLegacyRelations(tx);

      for (const column of [
        'enable_relation',
        'rel_forward',
        'rel_both',
        'rel_own',
        'rel_desc',
        'relations_text',
        'graph_layout_json',
      ]) {
        await tx.execute(`ALTER TABLE lore_categories DROP COLUMN ${column}`);
      }
    });
  },
  // Book-scoped, explicitly confirmed author decisions for cross-session reuse.
  async (db: DB) => {
    await db.execute(`CREATE TABLE IF NOT EXISTS ai_book_memory (
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      memory_key TEXT NOT NULL,
      value TEXT NOT NULL,
      source_message_id TEXT REFERENCES ai_messages(id) ON DELETE SET NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (book_id, memory_key)
    )`);
  },
  // Remove the redundant name field from the built-in character skeleton only.
  async (db: DB) => {
    const result = await db.execute("SELECT id, content FROM md_templates WHERE key = 'character'");
    for (const row of (result.rows ?? []) as { id: string; content: string }[]) {
      const next = row.content
        .replace(/^- 姓名：[ \t]*\r?\n/m, '')
        .replaceAll('- 姓名、年龄、外貌、身份。', '- 年龄、外貌、身份。')
        .replace('1. 姓名应符合人物身份、时代、地域和文化背景。',
          '1. 人物姓名使用卡片标题，须符合人物身份、时代、地域和文化背景。正文不另设姓名字段。');
      if (next !== row.content) {
        await db.execute('UPDATE md_templates SET content = ?, updated_at = ? WHERE id = ?',
          [next, Date.now(), row.id]);
      }
    }
  },
  // Volume events are derived through chapters.volume_id and event_chapters.
  async (db: DB) => {
    await db.execute('DROP TABLE IF EXISTS event_volumes');
  },
  // Structured narrative state and explicitly confirmed event progress.
  migrateNarrative,
  async (db: DB) => {
    await db.execute(`CREATE TABLE ai_connection_receipts (
      message_id TEXT NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('draft', 'beat')),
      local_key TEXT NOT NULL,
      item_id TEXT REFERENCES lore_items(id) ON DELETE SET NULL,
      beat_id TEXT REFERENCES narrative_beats(id) ON DELETE SET NULL,
      PRIMARY KEY (message_id, kind, local_key)
    )`);
    await db.execute(`CREATE TABLE ai_connection_reviews (
      message_id TEXT PRIMARY KEY REFERENCES ai_messages(id) ON DELETE CASCADE,
      state_json TEXT NOT NULL
    )`);
  },
  // 导向草稿采纳凭据保留删除后的空引用，避免重试重建。
  async (db: DB) => {
    await db.execute(`CREATE TABLE ai_card_adoptions (
      message_id TEXT NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,
      card_index INTEGER NOT NULL CHECK (card_index >= 0),
      item_id TEXT REFERENCES lore_items(id) ON DELETE SET NULL,
      PRIMARY KEY (message_id, card_index)
    )`);
  },
  // A beat's before/after states and change description cover the event's effect.
  async (db: DB) => {
    await db.execute('ALTER TABLE narrative_beats DROP COLUMN impact');
  },
  async (db: DB) => {
    await db.execute(`CREATE TABLE ai_rename_operations (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL UNIQUE REFERENCES ai_messages(id) ON DELETE CASCADE,
      book_id TEXT NOT NULL,
      card_id TEXT NOT NULL REFERENCES lore_items(id) ON DELETE CASCADE,
      old_title TEXT NOT NULL,
      new_title TEXT NOT NULL,
      keep_old_alias INTEGER NOT NULL,
      targets_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      applied_at INTEGER
    )`);
  },
];

export type LegacyRelationLine = {
  fromTitle: string;
  fromId: string;
  toTitle: string;
  toId: string;
  direction: RelationDirection;
  description: string;
};

export type LegacyParseResult = {
  relations: LegacyRelationLine[];
  errors: { line: number; raw: string; reason: string }[];
};

const LEGACY_LINE_RE = /^\s*([^->=|\n]+?)\s*(->|>|-)\s*([^>|\n]+?)\s*(?:\|\s*(.*?))?\s*$/;
const LEGACY_END_ID_RE = /^(.*)#([0-9a-z]{12})$/;

function splitLegacyEnd(raw: string): { title: string; id: string } {
  const text = raw.trim();
  const match = LEGACY_END_ID_RE.exec(text);
  return match ? { title: match[1].trim(), id: match[2] } : { title: text, id: '' };
}

/** Parse the legacy category-level relation text (migration only). */
export function parseLegacyRelations(text: string): LegacyParseResult {
  const relations: LegacyRelationLine[] = [];
  const errors: LegacyParseResult['errors'] = [];
  if (!text) {
    return { relations, errors };
  }
  text.split('\n').forEach((raw, line) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return;
    }
    const match = LEGACY_LINE_RE.exec(raw);
    if (!match) {
      errors.push({ line, raw, reason: '无法解析的关系行' });
      return;
    }
    const from = splitLegacyEnd(match[1]);
    const to = splitLegacyEnd(match[3]);
    if (!from.title || !to.title) {
      errors.push({ line, raw, reason: '关系参与方不能为空' });
      return;
    }
    const kind = match[2];
    const isOwn = kind === '>';
    relations.push({
      fromTitle: from.title,
      fromId: from.id,
      toTitle: to.title,
      toId: to.id,
      direction: kind === '->' ? 'directed' : kind === '>' ? 'directed' : 'bidirectional',
      description: isOwn ? '归属' : (match[4] ?? '').trim(),
    });
  });
  return { relations, errors };
}

type LegacyTx = Parameters<Parameters<DB['transaction']>[0]>[0];

async function resolveLegacyItemId(
  tx: LegacyTx,
  bookId: string,
  id: string,
  title: string,
): Promise<string | null> {
  if (id) {
    const row = (await tx.execute('SELECT id FROM lore_items WHERE id = ? AND book_id = ?', [
      id,
      bookId,
    ])).rows?.[0] as { id?: string } | undefined;
    return row?.id ?? null;
  }
  if (!title) {
    return null;
  }
  const rows = ((await tx.execute('SELECT id FROM lore_items WHERE book_id = ? AND title = ?', [
    bookId,
    title,
  ])).rows ?? []) as { id?: string }[];
  return rows.length === 1 && rows[0]?.id ? rows[0].id : null;
}

async function legacyDuplicateExists(
  tx: LegacyTx,
  sourceId: string,
  targetId: string,
  direction: RelationDirection,
  description: string,
): Promise<boolean> {
  const sql =
    direction === 'directed'
      ? `SELECT id FROM lore_relations
          WHERE source_item_id = ? AND target_item_id = ?
            AND direction = 'directed' AND description = ? LIMIT 1`
      : `SELECT id FROM lore_relations
          WHERE direction = ? AND description = ?
            AND ((source_item_id = ? AND target_item_id = ?)
              OR (source_item_id = ? AND target_item_id = ?)) LIMIT 1`;
  const params =
    direction === 'directed'
      ? [sourceId, targetId, description]
      : [direction, description, sourceId, targetId, targetId, sourceId];
  const res = await tx.execute(sql, params);
  return (res.rows?.length ?? 0) > 0;
}

async function migrateLegacyRelations(tx: LegacyTx): Promise<void> {
  const categories = ((await tx.execute(
    "SELECT id, book_id, relations_text FROM lore_categories WHERE relations_text != ''",
  )).rows ?? []) as { id: string; book_id: string | null; relations_text: string }[];
  const ts = Date.now();
  let sort = 0;

  for (const category of categories) {
    if (!category.book_id) {
      continue;
    }
    const parsed = parseLegacyRelations(category.relations_text);
    for (const error of parsed.errors) {
      console.warn(
        `[Moxia] relation migration skipped unparseable line (category ${category.id}, line ${error.line}): ${error.raw}`,
      );
    }
    for (const relation of parsed.relations) {
      const sourceId = await resolveLegacyItemId(
        tx,
        category.book_id,
        relation.fromId,
        relation.fromTitle,
      );
      const targetId = await resolveLegacyItemId(
        tx,
        category.book_id,
        relation.toId,
        relation.toTitle,
      );
      if (!sourceId || !targetId || sourceId === targetId) {
        console.warn(
          `[Moxia] relation migration skipped unresolved endpoint (category ${category.id}): ${relation.fromTitle} -> ${relation.toTitle}`,
        );
        continue;
      }
      if (
        await legacyDuplicateExists(
          tx,
          sourceId,
          targetId,
          relation.direction,
          relation.description,
        )
      ) {
        continue;
      }
      await tx.execute(
        `INSERT INTO lore_relations
           (id, source_item_id, target_item_id, direction, description, note, sort, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
        [
          makeId(),
          sourceId,
          targetId,
          relation.direction,
          relation.description,
          sort++,
          ts,
          ts,
        ],
      );
    }
  }
}

/** Remove the legacy thinking/reasoning_effort body fields from surviving rows. */
async function stripThinkingFields(db: DB): Promise<void> {
  const stripBody = (body: unknown): { body: Record<string, unknown>; changed: boolean } => {
    if (!body || typeof body !== 'object') {
      return { body: {}, changed: false };
    }
    const next = { ...(body as Record<string, unknown>) };
    let changed = false;
    if ('thinking' in next) {
      delete next.thinking;
      changed = true;
    }
    if ('reasoning_effort' in next) {
      delete next.reasoning_effort;
      changed = true;
    }
    return { body: next, changed };
  };

  // ai_configs.extra_json.body.thinking / reasoning_effort
  const configs = await db.execute('SELECT id, extra_json FROM ai_configs');
  for (const raw of (configs.rows ?? []) as { id: string; extra_json: string }[]) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw.extra_json || '{}');
    } catch {
      continue;
    }
    const { body, changed } = stripBody(parsed.body);
    if (!changed) {
      continue;
    }
    const next = { ...parsed };
    if (Object.keys(body).length > 0) {
      next.body = body;
    } else {
      delete next.body;
    }
    await db.execute('UPDATE ai_configs SET extra_json = ? WHERE id = ?', [
      JSON.stringify(next),
      raw.id,
    ]);
  }

  // app_settings.capabilityOverrides[*].model.thinking / reasoning_effort
  const setting = await db.execute(
    "SELECT value FROM app_settings WHERE key = 'capabilityOverrides'",
  );
  const settingRow = (setting.rows ?? [])[0] as { value: string } | undefined;
  if (!settingRow) {
    return;
  }
  let map: Record<string, { model?: Record<string, unknown> }>;
  try {
    map = JSON.parse(settingRow.value || '{}');
  } catch {
    return;
  }
  if (!map || typeof map !== 'object') {
    return;
  }
  let touched = false;
  for (const entry of Object.values(map)) {
    if (entry && entry.model && typeof entry.model === 'object') {
      const model = entry.model;
      if ('thinking' in model) {
        delete model.thinking;
        touched = true;
      }
      if ('reasoning_effort' in model) {
        delete model.reasoning_effort;
        touched = true;
      }
    }
  }
  if (touched) {
    await db.execute(
      "UPDATE app_settings SET value = ? WHERE key = 'capabilityOverrides'",
      [JSON.stringify(map)],
    );
  }
}

export async function migrate(db: DB): Promise<void> {
  const result = await db.execute('PRAGMA user_version');
  const current = Number(result.rows[0]?.user_version ?? 0);

  for (let version = current; version < migrations.length; version++) {
    await migrations[version](db);
    await db.execute(`PRAGMA user_version = ${version + 1}`);
  }
}

export const SCHEMA_VERSION = migrations.length;
