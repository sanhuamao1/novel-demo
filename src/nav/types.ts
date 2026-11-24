export type RootStackParamList = {
  Shelf: undefined;
  Main: undefined;
  BookForm: undefined;
};

export type TabParamList = {
  Chapters: undefined;
  Lore: undefined;
  Outline: undefined;
  Ai: undefined;
  Settings: undefined;
};

export type ChaptersStackParamList = {
  ChapterList: undefined;
  ChapterEditor: { chapterId: string };
};

export type LoreStackParamList = {
  LoreHome: undefined;
  CategoryList: { categoryId: string };
  ItemEdit: { itemId?: string; categoryId?: string };
  CategoryEdit: { categoryId?: string };
};

export type SettingsStackParamList = {
  SettingsHome: undefined;
  Poc: undefined;
};
