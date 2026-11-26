/**
 * Row types mirroring the v1 DDL (TECH §5.1). op-sqlite returns untyped rows,
 * so repos cast to these shapes at the boundary.
 */

export type BookStatus = 'writing' | 'done' | 'archived';
export type ChapterStatus = 'draft' | 'done' | 'revise';
export type Placement = 'lore' | 'outline' | 'event';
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
  scene_id: string | null;
  card_template_id: string | null;
  is_preset: number;
  builtin_key: string | null;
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

export type MdTemplateRow = {
  id: string;
  name: string;
  kind: 'skeleton' | 'prompt';
  content: string;
  is_preset: number;
  builtin_key: string | null;
  sort: number;
  created_at: number;
  updated_at: number;
};

export type SceneRow = {
  id: string;
  book_id: string | null;
  name: string;
  icon: string;
  type: 'menu' | 'card_gen' | 'book_idea' | 'chat';
  output_kind: 'text' | 'cards';
  system_prompt: string;
  switches: string;
  ai_config_id: string | null;
  is_builtin: number;
  builtin_key: string | null;
  sort: number;
  created_at: number;
  updated_at: number;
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
