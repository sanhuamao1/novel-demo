/**
 * Row types mirroring the v11 DDL. op-sqlite returns untyped rows, so repos cast
 * to these shapes at the boundary.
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
  /** Default card-generator capability key (e.g. `character`); null = none. */
  card_gen_capability: string | null;
  /** Optional generator preset id; null = use the default capability. */
  card_gen_preset_id: string | null;
  /** Stable preset key (`'outline_volume'` etc.); null for custom categories. */
  key: string | null;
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
  /** Pinned cards sort ahead of the rest within their category. */
  pinned: number;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type TemplateKind = 'skeleton';

export type MdTemplateRow = {
  id: string;
  /** Stable key for built-in skeletons (`character` …); null for user templates. */
  key: string | null;
  name: string;
  kind: TemplateKind;
  content: string;
  sort: number;
  created_at: number;
  updated_at: number;
};

/**
 * User preset: a saved conversation configuration (capability + instruction +
 * attachments + snippets + model). Book-scoped. See `docs/REFACTOR_CAPABILITIES.md`.
 */
export type PresetRow = {
  id: string;
  book_id: string;
  name: string;
  icon: string;
  capability_key: string;
  instruction: string;
  /** JSON array of `ContentRef`. */
  attachments_json: string;
  /** JSON array of `prompt_snippets.id`. */
  snippet_ids_json: string;
  /** JSON model override. */
  model_json: string;
  sort: number;
  created_at: number;
  updated_at: number;
};

/** Quick prompt snippet; `book_id` null = global. */
export type PromptSnippetRow = {
  id: string;
  book_id: string | null;
  name: string;
  content: string;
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
  /** Bound capability key; `'chat'` = default dialogue. */
  capability_key: string;
  /** Bound user preset id; null = no preset. */
  preset_id: string | null;
  /** JSON `SessionConfig`: { attachments, snippetIds, instruction, model }. */
  config_json: string;
  ai_config_id: string | null;
  /** Model chosen for this session; null falls back to the provider default. */
  model: string | null;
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
