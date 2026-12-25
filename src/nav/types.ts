export type RootStackParamList = {
  Shelf: undefined;
  Main: { tab?: keyof TabParamList } | undefined;
  BookForm: undefined;
  BookIdea: { sessionId?: string } | undefined;
  ConnectionReview: { messageId: string; bookId: string };
  CardDraftDetail: {
    messageId: string;
    index: number;
    mode: 'create' | 'stage';
    bookId?: string;
    /** Conversation the draft belongs to; adopted cards are re-attached to it. */
    sessionId?: string;
    /** The draft targets an existing card (show a diff against it). */
    update?: boolean;
  };
  // Debug/config screens reachable from the shelf (same components as Settings).
  AiConfigList: undefined;
  AiConfigEdit: { configId?: string };
  PresetCapability: undefined;
  PresetEdit: { presetId?: string } | undefined;
  CapabilityEdit: { capabilityKey: string };
  TemplateList: undefined;
  TemplateEdit: { templateId?: string };
};

export type TabParamList = {
  Chapters: undefined;
  Outline: undefined;
  Lore: undefined;
  Ai: {
    /** 从章节或范围入口打开独立会话。 */
    readScope?: import('../ai/agent/session/sessionConfig').SessionReadScope;
    /** Pre-filled input text (e.g. a category card-generation prompt). */
    prefill?: string;
    /** Card to @-associate on open (card-list edit → AI). */
    itemId?: string;
  } | undefined;
  Settings: undefined;
};

/** Shared params for the reusable card editor (lore + outline/event cards). */
export type ItemEditParams = { itemId?: string; categoryId?: string; isNew?: boolean };
export type ItemPreviewParams = {
  itemId: string;
  categoryId?: string;
  /** Show a settings gear (opened from the 设定「文档」aggregate tab). */
  docSettings?: boolean;
};

export type ChaptersStackParamList = {
  ChapterList: undefined;
  ChapterEditor: { chapterId: string; view?: 'body' | 'outline' };
  VersionList: { chapterId: string };
  VersionDiff: { chapterId: string; versionId: string; againstVersionId?: string };
  ItemPreview: ItemPreviewParams;
  ItemEdit: ItemEditParams;
};

/** Outline/event cards reuse the shared `ItemPreview`/`ItemEdit` screens. */
export type OutlineStackParamList = {
  OutlineHome: undefined;
  ItemPreview: ItemPreviewParams;
  ItemEdit: ItemEditParams;
};

export type LoreStackParamList = {
  CategoryList: { categoryId?: string } | undefined;
  ItemPreview: ItemPreviewParams;
  ItemEdit: ItemEditParams;
  CategoryEdit: { categoryId?: string; mode?: 'card' | 'document' };
};

export type SettingsStackParamList = {
  SettingsHome: undefined;
  About: undefined;
  TemplateList: undefined;
  TemplateEdit: { templateId?: string };
  PresetCapability: undefined;
  PresetEdit: { presetId?: string } | undefined;
  CapabilityEdit: { capabilityKey: string };
  AiConfigList: undefined;
  AiConfigEdit: { configId?: string };
  AiWire: undefined;
};
