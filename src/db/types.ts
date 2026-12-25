/**
 * Row types mirroring the migrated schema (authoritative DDL in
 * `src/db/migrations.ts`). op-sqlite returns untyped rows, so repos cast to
 * these shapes at the boundary.
 */

export type BookStatus = 'writing' | 'done' | 'archived';
/** 待写（已定章纲未动笔）/ 草稿（在写）/ 完成。 */
export type ChapterStatus = 'pending' | 'draft' | 'done';
export type Placement = 'lore' | 'outline' | 'narrative';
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
  /** 章纲（纯文本；与正文同属一章，编辑器内可切换编辑）。 */
  outline: string;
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
  card_template_id: string | null;
  /** Stable preset key (`'outline_volume'` etc.); null for custom categories. */
  key: string | null;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type RelationDirection = 'directed' | 'bidirectional' | 'undirected';
export type RelationPosition = 'source' | 'target';

export type LoreRelationRow = {
  id: string;
  source_item_id: string;
  target_item_id: string;
  direction: RelationDirection;
  description: string;
  note: string | null;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type LoreRelationWithPosition = LoreRelationRow & {
  position: RelationPosition;
  source_title: string;
  target_title: string;
  source_category_id: string;
  target_category_id: string;
  source_category_name: string;
  target_category_name: string;
};

export type EventPlaceLink = {
  event_id: string;
  place_id: string;
  place_title: string;
  category_id: string;
  category_name: string;
};

export type EventParticipantRow = {
  id: string;
  event_id: string;
  character_id: string;
  role: string;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type EventParticipantView = EventParticipantRow & {
  character_title: string;
  category_id: string;
  category_name: string;
};

export type EventChapterLink = {
  event_id: string;
  chapter_id: string;
  chapter_title: string;
};

export type StoryStatus = 'not_started' | 'in_progress' | 'completed';
export type EventDetails = {
  event_id: string;
  story_status: StoryStatus;
  started_chapter_id: string | null;
  completed_chapter_id: string | null;
};
export type NarrativeDetails = { line_id: string; initial_state: string };
export type NarrativeSubject = { line_id: string; item_id: string; role: string };
export type NarrativeSubjectView = NarrativeSubject & {
  item_title: string; category_id: string; category_name: string;
};

export type NarrativeBeatRow = {
  id: string;
  line_id: string;
  event_id: string;
  sort: number;
  change_type: string;
  change_description: string;
  state_before: string;
  state_after: string;
  impact: string;
  created_at: number;
  updated_at: number;
};

export type NarrativeBeatView = NarrativeBeatRow & {
  event_title: string;
  event_category_id: string;
  event_category_name: string;
  story_status?: StoryStatus;
};

export type NarrativeBeatRevision = {
  id: string;
  beat_id: string;
  previous_state_after: string;
  state_after: string;
  created_at: number;
};

export type LoreItemRow = {
  id: string;
  book_id: string;
  category_id: string;
  title: string;
  content_md: string;
  /** JSON array of alternate names used when recognizing body mentions. */
  aliases_json: string;
  /** Pinned cards sort ahead of the rest within their category. */
  pinned: number;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type MentionSourceType = 'lore_item' | 'chapter';

export type ContentMentionRow = {
  id: string;
  book_id: string;
  source_type: MentionSourceType;
  source_id: string;
  target_item_id: string;
  mention_text: string;
  occurrence_count: number;
  created_at: number;
  updated_at: number;
};

export type TemplateKind = 'skeleton' | 'rule';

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
 * User preset: a saved conversation configuration (instruction + attachments +
 * model). Book-scoped.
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
  /** JSON model override (`SceneModelJson`). */
  model_json: string;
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
  /** 导向 stage tag (`'setup'|'world'|…`); null = a normal chat session. */
  stage_key: string | null;
  /** Bound user preset id; null = no preset. */
  preset_id: string | null;
  /** JSON `SessionConfig`: { attachments, instruction, model }. */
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
  /** When this session's content was first generated (0 = never); for stage staleness. */
  baseline_at: number;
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

/** A persisted agent step (reasoning / tool call). Display only, never replayed. */
export type AiTraceKind = 'reasoning' | 'tool';
export type AiTraceRow = {
  id: string;
  session_id: string;
  message_id: string | null;
  step_index: number;
  kind: AiTraceKind;
  tool: string | null;
  args_json: string | null;
  result_digest: string | null;
  status: string;
  created_at: number;
};

/** A book plus the aggregate stats shown on the shelf. */
export type BookWithStats = BookRow & {
  word_count: number;
  chapter_count: number;
  last_active_at: number;
};

export type VersionTrigger = 'manual' | 'rollback' | 'ai_adopt' | 'session' | 'import';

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
