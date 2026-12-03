/**
 * Row types mirroring the v1 DDL (TECH §5.1). op-sqlite returns untyped rows,
 * so repos cast to these shapes at the boundary.
 */

export type BookStatus = 'writing' | 'done' | 'archived';
export type ChapterStatus = 'draft' | 'done' | 'revise';
export type Placement = 'lore' | 'outline';
export type CategoryView = 'card' | 'document';

export type BookRow = {
  id: string;
  title: string;
  status: BookStatus;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type ChapterRow = {
  id: string;
  book_id: string;
  title: string;
  content: string;
  status: ChapterStatus;
  word_count: number;
  summary: string | null;
  summary_at: number | null;
  /** Owning volume (a `lore_items` outline/篇纲 card id); null = 未分篇. */
  volume_id: string | null;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type CategoryRow = {
  id: string;
  book_id: string | null;
  name: string;
  icon: string;
  placement: Placement;
  view: CategoryView;
  enable_relation: number;
  rel_forward: number;
  rel_both: number;
  rel_desc: number;
  relations_text: string;
  graph_layout_json: string;
  card_template_id: string | null;
  /** Card-generator scene bound to this category (nullable). */
  card_gen_scene_id: string | null;
  /** Stable preset key (`'outline_volume'` etc.); null for custom categories. */
  preset_key: string | null;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type LoreItemRow = {
  id: string;
  book_id: string;
  category_id: string;
  title: string;
  content_md: string;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type TemplateKind = 'skeleton';

export type MdTemplateRow = {
  id: string;
  name: string;
  kind: TemplateKind;
  content: string;
  is_preset: number;
  sort: number;
  created_at: number;
  updated_at: number;
};

/**
 * A scene's single role. It derives the entry group, execution, output format
 * and shared output template (see `lib/sceneRole.ts`):
 *   polish  → menu group,  selection polish,      text   (纯文本模板)
 *   summary → menu group,  chapter summary,       text   (纯文本模板)
 *   card    → card group,  card generator,        cards  (卡片模板)
 *   idea    → idea group,  灵感起书,               cards  (卡片模板)
 */
export type SceneRole = 'polish' | 'summary' | 'card' | 'idea';

export type SceneRow = {
  id: string;
  book_id: string | null;
  name: string;
  icon: string;
  role: SceneRole;
  system_prompt: string;
  scene_model_json: string;
  /** JSON array of context keys injected into the system prompt ("前置环境"). */
  context_json: string;
  is_builtin: number;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type AiConfigRow = {
  id: string;
  name: string;
  base_url: string;
  api_key: string;
  /** Default model (`models_json[0]` unless changed in the editor). */
  model: string;
  /** JSON array of selectable model ids for this provider. */
  models_json: string;
  temperature: number;
  max_tokens: number;
  extra_json: string;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type AiSessionRow = {
  id: string;
  book_id: string | null;
  scene_id: string | null;
  ai_config_id: string | null;
  /** Model chosen for this session; null falls back to the provider default. */
  model: string | null;
  anchor_type: string;
  anchor_id: string | null;
  title: string;
  system_snapshot: string | null;
  pinned: number;
  unread: number;
  draft: string;
  turn_count: number;
  last_message_at: number | null;
  created_at: number;
  updated_at: number;
};

export type AiMessageRole = 'user' | 'assistant' | 'system';
export type AiMessageStatus = 'streaming' | 'done' | 'error' | 'aborted';

export type AiMessageRow = {
  id: string;
  session_id: string;
  role: AiMessageRole;
  content: string;
  status: AiMessageStatus;
  context_json: string | null;
  meta_json: string;
  sort: number;
  created_at: number;
};

/** A book plus the aggregate stats shown on the shelf. */
export type BookWithStats = BookRow & {
  word_count: number;
  chapter_count: number;
  last_active_at: number;
};

export type VersionTrigger = 'manual' | 'rollback' | 'ai_adopt' | 'import';

/** Maps a `chapter_snapshots` row; UI calls these "versions". */
export type ChapterVersion = {
  id: string;
  chapter_id: string;
  content: string;
  word_count: number;
  content_hash: string;
  trigger: VersionTrigger;
  note: string | null;
  locked: number;
  created_at: number;
};
