export type RootStackParamList = {
  Shelf: undefined;
  Main: undefined;
  BookForm: undefined;
  BookIdea: { sessionId?: string } | undefined;
  Blueprint: { messageId: string };
  // Debug/config screens reachable from the shelf (same components as Settings).
  AiConfigList: undefined;
  AiConfigEdit: { configId?: string };
  SceneList: undefined;
  SceneEdit: { sceneId?: string } | undefined;
  TemplateList: undefined;
  TemplateEdit: { templateId?: string };
};

export type TabParamList = {
  Chapters: undefined;
  Outline: undefined;
  Lore: undefined;
  Ai: { sceneId?: string } | undefined;
  Settings: undefined;
};

/** Shared params for the reusable card editor (lore + outline/event cards). */
export type ItemEditParams = { itemId?: string; categoryId?: string; isNew?: boolean };
export type ItemPreviewParams = { itemId: string; categoryId?: string };

export type ChaptersStackParamList = {
  ChapterList: undefined;
  ChapterEditor: { chapterId: string };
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
  CategoryEdit: { categoryId?: string };
};

export type SettingsStackParamList = {
  SettingsHome: undefined;
  TemplateList: undefined;
  TemplateEdit: { templateId?: string };
  SceneList: undefined;
  SceneEdit: { sceneId?: string } | undefined;
  AiConfigList: undefined;
  AiConfigEdit: { configId?: string };
};
