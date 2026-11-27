export type RootStackParamList = {
  Shelf: undefined;
  Main: undefined;
  BookForm: undefined;
};

export type TabParamList = {
  Chapters: undefined;
  Lore: undefined;
  Outline: undefined;
  Ai: { sceneId?: string } | undefined;
  Settings: undefined;
};

export type ChaptersStackParamList = {
  ChapterList: undefined;
  ChapterEditor: { chapterId: string };
  VersionList: { chapterId: string };
  VersionDiff: { chapterId: string; versionId: string; againstVersionId?: string };
};

export type LoreStackParamList = {
  LoreHome: undefined;
  CategoryList: { categoryId: string };
  ItemEdit: { itemId?: string; categoryId?: string; isNew?: boolean };
  CategoryEdit: { categoryId?: string };
};

/** Outline/event cards reuse the shared `ItemEditScreen`, so the param shape matches. */
export type OutlineStackParamList = {
  OutlineHome: undefined;
  ItemEdit: { itemId?: string; categoryId?: string; isNew?: boolean };
};

export type SettingsStackParamList = {
  SettingsHome: undefined;
  TemplateList: undefined;
  TemplateEdit: { templateId?: string; kind?: 'skeleton' | 'prompt' | 'output' };
  SceneList: undefined;
  SceneEdit: { sceneId?: string } | undefined;
  AiConfigList: undefined;
  AiConfigEdit: { configId?: string };
};
