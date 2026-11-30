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
  Lore: undefined;
  Ai: { sceneId?: string } | undefined;
  Settings: undefined;
};

/** Shared params for the reusable card editor (lore + outline/event cards). */
export type ItemEditParams = { itemId?: string; categoryId?: string; isNew?: boolean };

export type ChaptersStackParamList = {
  ChapterList: undefined;
  ChapterEditor: { chapterId: string };
  VersionList: { chapterId: string };
  VersionDiff: { chapterId: string; versionId: string; againstVersionId?: string };
  ItemEdit: ItemEditParams;
};

export type LoreStackParamList = {
  LoreHome: undefined;
  CategoryList: { categoryId: string };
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
