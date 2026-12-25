import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import ReorderableList, {
  reorderItems,
  useReorderableDrag,
  type ReorderableListReorderEvent,
} from 'react-native-reorderable-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ChevronIcon } from '../../components/CopyIcon';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { getDb } from '../../db/db';
import { getVolumeCategory } from '../../db/repos/categories';
import {
  applyChapterReorder,
  createChapter,
  deleteChapter,
  listChapterSummaries,
  searchChapters,
  setChapterVolume,
  updateChapterStatus,
  updateChapterTitle,
  type ChapterFilter,
  type ChapterSummary,
} from '../../db/repos/chapters';
import { createItem, listByCategory } from '../../db/repos/items';
import type { CategoryRow, ChapterStatus, LoreItemRow } from '../../db/types';
import { useCardActions } from '../../hooks/useCardActions';
import {
  CHAPTER_STATUS_COLOR,
  CHAPTER_STATUS_LABEL,
  CHAPTER_STATUS_OPTIONS,
  formatWordCount,
} from '../../lib/format';
import type { ChaptersStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'ChapterList'>;

type Anchor = { x: number; y: number; w: number; h: number };

const FILTERS: { key: ChapterFilter['status']; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待写' },
  { key: 'draft', label: '草稿' },
  { key: 'done', label: '完成' },
];

/** Default scaffold written into `outline` when creating a bare 章纲. */
const OUTLINE_TEMPLATE = '- 目标：\n- 看点：';

/** Which field the list is showing: chapter 正文 vs 章纲. */
type ListView = 'body' | 'outline';

/** Flattened list model: folder headers (non-draggable) + chapter rows. */
type Entry =
  | { kind: 'header'; key: string; volume: LoreItemRow; count: number }
  | { kind: 'chapter'; key: string; chapter: ChapterSummary; hidden: boolean; indented: boolean };

type RowProps = {
  chapter: ChapterSummary;
  view: ListView;
  onOpen: (chapter: ChapterSummary) => void;
  onMenu: (chapter: ChapterSummary) => void;
  onStatus: (chapter: ChapterSummary, anchor: Anchor) => void;
  onBeforeDrag: () => void;
};

const keyExtractor = (item: Entry) => item.key;

const ChapterRowItem = memo(function ChapterRowView({
  chapter,
  view,
  onOpen,
  onMenu,
  onStatus,
  onBeforeDrag,
}: RowProps) {
  const drag = useReorderableDrag();
  const dotRef = useRef<ComponentRef<typeof View>>(null);
  const isOutline = view === 'outline';
  const previewLine = isOutline ? chapter.outline?.split('\n')[0] : chapter.summary?.split('\n')[0];

  const openStatus = () => {
    dotRef.current?.measureInWindow((x, y, w, h) => onStatus(chapter, { x, y, w, h }));
  };

  const startDrag = () => {
    onBeforeDrag();
    drag();
  };

  return (
    <View style={styles.row}>
      <Pressable
        onLongPress={startDrag}
        delayLongPress={120}
        hitSlop={8}
        style={styles.handle}
        accessibilityRole="button"
        accessibilityLabel="拖动章节">
        <Text style={styles.handleText}>☰</Text>
      </Pressable>

      <Pressable
        style={styles.rowBody}
        onPress={() => onOpen(chapter)}
        onLongPress={() => onMenu(chapter)}
        delayLongPress={350}>
        <View style={styles.titleRow}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {chapter.title}
          </Text>
          {isOutline ? null : (
            <Text style={styles.metaText}>{formatWordCount(chapter.word_count)} 字</Text>
          )}
        </View>
        {previewLine ? (
          <Text style={styles.rowSummary} numberOfLines={1}>
            {previewLine}
          </Text>
        ) : null}
      </Pressable>

      <View ref={dotRef} collapsable={false} style={styles.dotSlot}>
        <Pressable
          onPress={openStatus}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`章节状态：${CHAPTER_STATUS_LABEL[chapter.status]}`}>
          <View style={[styles.statusDot, { backgroundColor: CHAPTER_STATUS_COLOR[chapter.status] }]} />
        </Pressable>
      </View>
    </View>
  );
});

export function ChapterListScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();

  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [searchResults, setSearchResults] = useState<ChapterSummary[] | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [volumes, setVolumes] = useState<LoreItemRow[]>([]);
  const [volumeCategory, setVolumeCategory] = useState<CategoryRow | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const [statusFilter, setStatusFilter] = useState<ChapterFilter['status']>('all');
  const [listView, setListView] = useState<ListView>('body');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const [menuChapter, setMenuChapter] = useState<ChapterSummary | null>(null);
  const [renamingChapter, setRenamingChapter] = useState<ChapterSummary | null>(null);
  const [deletingChapter, setDeletingChapter] = useState<ChapterSummary | null>(null);
  const [statusChapter, setStatusChapter] = useState<ChapterSummary | null>(null);
  const [statusAnchor, setStatusAnchor] = useState<Anchor | null>(null);
  const [movingChapter, setMovingChapter] = useState<ChapterSummary | null>(null);

  const [menuVolume, setMenuVolume] = useState<LoreItemRow | null>(null);
  const [renamingVolume, setRenamingVolume] = useState<LoreItemRow | null>(null);
  const [deletingVolume, setDeletingVolume] = useState<LoreItemRow | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [rows, cat] = await Promise.all([
      listChapterSummaries(db, bookId),
      getVolumeCategory(db, bookId),
    ]);
    const volumeRows = cat ? await listByCategory(db, cat.id) : [];
    setChapters(rows);
    setVolumeCategory(cat);
    setVolumes(volumeRows);
    setReloadTick(current => current + 1);
  }, [bookId]);

  const cardActions = useCardActions(load);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load chapters failed', error));
    }, [load]),
  );

  const deferredQuery = useDeferredValue(query);
  const queryTerm = deferredQuery.trim();

  // Search in SQLite so full chapter bodies never need to stay in list state.
  useEffect(() => {
    if (!bookId || !queryTerm) {
      setSearchResults(null);
      return;
    }
    let cancelled = false;
    getDb()
      .then(db => searchChapters(db, bookId, { status: statusFilter, query: queryTerm }))
      .then(rows => {
        if (!cancelled) {
          setSearchResults(rows);
        }
      })
      .catch(error => console.log('[Moxia] search chapters failed', error));
    return () => {
      cancelled = true;
    };
  }, [bookId, queryTerm, statusFilter, reloadTick]);

  const visibleChapters = useMemo(() => {
    if (queryTerm) {
      return searchResults ?? [];
    }
    if (statusFilter === 'all') {
      return chapters;
    }
    return chapters.filter(chapter => chapter.status === statusFilter);
  }, [queryTerm, searchResults, chapters, statusFilter]);

  const isFiltering = statusFilter !== 'all' || query.trim() !== '';

  // Flatten into header/chapter entries. Every chapter stays in the list even
  // when its folder is collapsed (rendered as a hidden zero-height row) so the
  // reorder library's index-based tracking stays stable while dragging.
  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    const volumeIds = new Set(volumes.map(v => v.id));
    const buckets = new Map<string, ChapterSummary[]>();
    const ungrouped: ChapterSummary[] = [];
    for (const chapter of visibleChapters) {
      if (chapter.volume_id && volumeIds.has(chapter.volume_id)) {
        const bucket = buckets.get(chapter.volume_id);
        if (bucket) {
          bucket.push(chapter);
        } else {
          buckets.set(chapter.volume_id, [chapter]);
        }
      } else {
        ungrouped.push(chapter);
      }
    }
    const totals = new Map<string, number>();
    for (const chapter of chapters) {
      if (chapter.volume_id) {
        totals.set(chapter.volume_id, (totals.get(chapter.volume_id) ?? 0) + 1);
      }
    }
    for (const chapter of ungrouped) {
      out.push({ kind: 'chapter', key: `c:${chapter.id}`, chapter, hidden: false, indented: false });
    }
    for (const volume of volumes) {
      const kids = buckets.get(volume.id) ?? [];
      if (isFiltering && kids.length === 0) {
        continue;
      }
      const count = totals.get(volume.id) ?? 0;
      out.push({ kind: 'header', key: `h:${volume.id}`, volume, count });
      const hidden = !isFiltering && !!collapsed[volume.id];
      for (const chapter of kids) {
        out.push({ kind: 'chapter', key: `c:${chapter.id}`, chapter, hidden, indented: true });
      }
    }
    return out;
  }, [visibleChapters, volumes, chapters, collapsed, isFiltering]);

  const handleAddChapter = useCallback(
    async (volumeId: string | null) => {
      if (!bookId) {
        return;
      }
      const db = await getDb();
      const chapter = await createChapter(db, { bookId, volumeId, status: 'draft' });
      navigation.navigate('ChapterEditor', { chapterId: chapter.id, view: 'body' });
    },
    [bookId, navigation],
  );

  const handleAddOutline = useCallback(
    async (volumeId: string | null) => {
      if (!bookId) {
        return;
      }
      const db = await getDb();
      const chapter = await createChapter(db, {
        bookId,
        volumeId,
        status: 'pending',
        outline: OUTLINE_TEMPLATE,
      });
      navigation.navigate('ChapterEditor', { chapterId: chapter.id, view: 'outline' });
    },
    [bookId, navigation],
  );

  /** Folder-header ＋ and the empty-state CTA follow the current list view. */
  const handleAddInView = useCallback(
    (volumeId: string | null) => {
      if (listView === 'outline') {
        return handleAddOutline(volumeId);
      }
      return handleAddChapter(volumeId);
    },
    [listView, handleAddChapter, handleAddOutline],
  );

  const handleAddVolume = useCallback(async () => {
    if (!bookId || !volumeCategory) {
      return;
    }
    const db = await getDb();
    await createItem(db, { bookId, categoryId: volumeCategory.id, content: '' });
    await load();
  }, [bookId, volumeCategory, load]);

  const toggleVolume = useCallback((id: string) => {
    setCollapsed(current => ({ ...current, [id]: !current[id] }));
  }, []);

  const patchChapter = useCallback((id: string, patch: Partial<ChapterSummary>) => {
    setChapters(prev => prev.map(ch => (ch.id === id ? { ...ch, ...patch } : ch)));
    setSearchResults(prev =>
      prev ? prev.map(ch => (ch.id === id ? { ...ch, ...patch } : ch)) : prev,
    );
  }, []);

  const handleRenameChapter = useCallback(
    async (title: string) => {
      if (!renamingChapter) {
        return;
      }
      const db = await getDb();
      const nextTitle = title.trim() || '未命名章节';
      await updateChapterTitle(db, renamingChapter.id, title);
      setRenamingChapter(null);
      patchChapter(renamingChapter.id, { title: nextTitle });
    },
    [renamingChapter, patchChapter],
  );

  const handleDeleteChapter = useCallback(async () => {
    if (!deletingChapter) {
      return;
    }
    const db = await getDb();
    await deleteChapter(db, deletingChapter.id);
    const id = deletingChapter.id;
    setDeletingChapter(null);
    setChapters(prev => prev.filter(ch => ch.id !== id));
    setSearchResults(prev => (prev ? prev.filter(ch => ch.id !== id) : prev));
  }, [deletingChapter]);

  const handleStatus = useCallback(
    async (chapter: ChapterSummary, status: ChapterStatus) => {
      const db = await getDb();
      await updateChapterStatus(db, chapter.id, status);
      patchChapter(chapter.id, { status });
      setStatusChapter(prev => (prev && prev.id === chapter.id ? { ...prev, status } : prev));
    },
    [patchChapter],
  );

  const handleMoveChapter = useCallback(
    async (chapter: ChapterSummary, volumeId: string | null) => {
      setMovingChapter(null);
      if (chapter.volume_id === volumeId) {
        return;
      }
      const db = await getDb();
      await setChapterVolume(db, chapter.id, volumeId);
      patchChapter(chapter.id, { volume_id: volumeId });
    },
    [patchChapter],
  );

  const handleReorder = useCallback(
    (event: ReorderableListReorderEvent) => {
      const next = reorderItems(entries, event.from, event.to);
      // Walk the reordered list; a chapter belongs to the nearest header above
      // it (none = 未分篇). This makes the drop target self-correcting and lets
      // dragging a chapter out above the first folder detach it.
      let currentVolume: string | null = null;
      const orderedChapterIds: string[] = [];
      const changes: { id: string; volumeId: string | null }[] = [];
      for (const entry of next) {
        if (entry.kind === 'header') {
          currentVolume = entry.volume.id;
          continue;
        }
        orderedChapterIds.push(entry.chapter.id);
        if (entry.chapter.volume_id !== currentVolume) {
          changes.push({ id: entry.chapter.id, volumeId: currentVolume });
        }
      }
      setCollapsed({});
      getDb()
        .then(async db => {
          await applyChapterReorder(db, orderedChapterIds, changes);
          await load();
        })
        .catch(error => {
          Alert.alert('章节排序失败', error instanceof Error ? error.message : '请刷新后重试。');
          load().catch(refreshError => console.log('[Moxia] reload chapters failed', refreshError));
        });
    },
    [entries, load],
  );

  const handleRenameVolume = useCallback(
    async (title: string) => {
      const target = renamingVolume;
      if (!target) {
        return;
      }
      setRenamingVolume(null);
      await cardActions.rename(target, title);
    },
    [renamingVolume, cardActions],
  );

  const handleDeleteVolume = useCallback(async () => {
    const target = deletingVolume;
    if (!target) {
      return;
    }
    setDeletingVolume(null);
    await cardActions.remove(target);
  }, [deletingVolume, cardActions]);

  const addMenuItems: ActionSheetItem[] = [
    { label: '新建章', onPress: () => handleAddChapter(null) },
    { label: '新建章纲', onPress: () => handleAddOutline(null) },
    { label: '新建篇', onPress: () => handleAddVolume() },
  ];

  const chapterMenuItems: ActionSheetItem[] = menuChapter
    ? [
        { label: '移动到篇…', onPress: () => setMovingChapter(menuChapter) },
        { label: '重命名', onPress: () => setRenamingChapter(menuChapter) },
        { label: '删除', onPress: () => setDeletingChapter(menuChapter), destructive: true },
      ]
    : [];

  const moveItems: ActionSheetItem[] = movingChapter
    ? [
        ...volumes.map(volume => ({
          label: movingChapter.volume_id === volume.id ? `${volume.title}（当前）` : volume.title,
          onPress: () => handleMoveChapter(movingChapter, volume.id),
        })),
        ...(movingChapter.volume_id
          ? [
              {
                label: '移出篇',
                onPress: () => handleMoveChapter(movingChapter, null),
              },
            ]
          : []),
      ]
    : [];

  const volumeMenuItems: ActionSheetItem[] = menuVolume
    ? [
        {
          label: '打开篇纲',
          onPress: () =>
            volumeCategory &&
            navigation.navigate('ItemEdit', {
              itemId: menuVolume.id,
              categoryId: volumeCategory.id,
            }),
        },
        { label: '重命名', onPress: () => setRenamingVolume(menuVolume) },
        { label: '删除', onPress: () => setDeletingVolume(menuVolume), destructive: true },
      ]
    : [];

  const statusItems: PopoverItem[] = CHAPTER_STATUS_OPTIONS.map(option => ({
    key: option,
    label: CHAPTER_STATUS_LABEL[option],
    color: CHAPTER_STATUS_COLOR[option],
    active: statusChapter?.status === option,
    onPress: () => {
      if (statusChapter) {
        handleStatus(statusChapter, option).catch(error =>
          console.log('[Moxia] update status failed', error),
        );
      }
    },
  }));

  const closeStatus = useCallback(() => {
    setStatusChapter(null);
    setStatusAnchor(null);
  }, []);

  const handleOpenChapter = useCallback(
    (chapter: ChapterSummary) => {
      navigation.navigate('ChapterEditor', {
        chapterId: chapter.id,
        view: listView === 'outline' ? 'outline' : 'body',
      });
    },
    [navigation, listView],
  );

  const handleMenuChapter = useCallback((chapter: ChapterSummary) => {
    setMenuChapter(chapter);
  }, []);

  const handleStatusPress = useCallback((chapter: ChapterSummary, anchor: Anchor) => {
    setStatusChapter(chapter);
    setStatusAnchor(anchor);
  }, []);

  const handleBeforeDrag = useCallback(() => setCollapsed({}), []);

  const renderEntry = useCallback(
    ({ item }: { item: Entry }) => {
      if (item.kind === 'header') {
        const volume = item.volume;
        return (
          <View style={styles.folderHeader}>
            <Pressable
              style={styles.folderTitleRow}
              onPress={() => toggleVolume(volume.id)}
              onLongPress={() => setMenuVolume(volume)}
              delayLongPress={350}>
              <ChevronIcon open={!collapsed[volume.id]} color={colors.textMuted} size={16} />
              <Text style={styles.folderTitle} numberOfLines={1}>
                {volume.title}
              </Text>
              <Text style={styles.folderCount}>{item.count}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                handleAddInView(volume.id).catch(error =>
                  console.log('[Moxia] add chapter to volume failed', error),
                );
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="在本篇新建章节">
              <Text style={styles.folderAddText}>＋</Text>
            </Pressable>
          </View>
        );
      }
      if (item.hidden) {
        return <View style={styles.hiddenRow} />;
      }
      return (
        <View style={item.indented ? styles.indentedRow : undefined}>
          <ChapterRowItem
            chapter={item.chapter}
            view={listView}
            onOpen={handleOpenChapter}
            onMenu={handleMenuChapter}
            onStatus={handleStatusPress}
            onBeforeDrag={handleBeforeDrag}
          />
        </View>
      );
    },
    [
      collapsed,
      toggleVolume,
      handleAddInView,
      listView,
      handleOpenChapter,
      handleMenuChapter,
      handleStatusPress,
      handleBeforeDrag,
    ],
  );

  const empty = entries.length === 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.actionsRow}>
        {searchOpen ? (
          <>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索标题或正文"
              autoFocus
              style={styles.headerSearch}
            />
            <Pressable
              onPress={() => {
                setQuery('');
                setSearchOpen(false);
              }}
              hitSlop={10}>
              <CloseIcon color={colors.textMuted} />
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.viewToggle}>
              {(['body', 'outline'] as ListView[]).map(v => {
                const active = v === listView;
                return (
                  <Pressable
                    key={v}
                    onPress={() => setListView(v)}
                    style={[styles.viewToggleBtn, active && styles.viewToggleBtnActive]}>
                    <Text style={[styles.viewToggleText, active && styles.viewToggleTextActive]}>
                      {v === 'body' ? '章节' : '章纲'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.actionsRight}>
              <Pressable onPress={() => setSearchOpen(true)} hitSlop={10}>
                <SearchIcon color={colors.textMuted} />
              </Pressable>
              <Pressable
                onPress={() => setAddMenuOpen(true)}
                hitSlop={10}
                style={styles.addButton}>
                <Text style={styles.addButtonText}>＋</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      {searchOpen ? null : (
        <View style={styles.filterRow}>
          {FILTERS.map(filter => {
            const active = filter.key === statusFilter;
            return (
              <Pressable
                key={filter.key}
                onPress={() => setStatusFilter(filter.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}>
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {filter.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {empty ? (
        <EmptyState
          title={
            chapters.length === 0 && volumes.length === 0 ? '还没有章节' : '没有匹配的章节'
          }
          body={
            chapters.length === 0 && volumes.length === 0
              ? '点击右侧 ＋ 新建章、章纲或篇。'
              : '换个筛选或关键词试试。'
          }
        />
      ) : (
        <ReorderableList
          data={entries}
          keyExtractor={keyExtractor}
          renderItem={renderEntry}
          onReorder={handleReorder}
          dragEnabled={!isFiltering}
          style={styles.list}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={addMenuOpen}
        items={addMenuItems}
        onClose={() => setAddMenuOpen(false)}
      />

      <ActionSheet
        visible={menuChapter !== null}
        items={chapterMenuItems}
        onClose={() => setMenuChapter(null)}
      />

      <ActionSheet
        visible={movingChapter !== null}
        items={moveItems}
        onClose={() => setMovingChapter(null)}
      />

      <ActionSheet
        visible={menuVolume !== null}
        items={volumeMenuItems}
        onClose={() => setMenuVolume(null)}
      />

      <Popover
        visible={statusChapter !== null && statusAnchor !== null}
        items={statusItems}
        onClose={closeStatus}
        top={statusAnchor ? statusAnchor.y + statusAnchor.h + 6 : 0}
        right={statusAnchor ? Math.max(spacing.lg, width - (statusAnchor.x + statusAnchor.w)) : spacing.lg}
      />

      <PromptDialog
        visible={renamingChapter !== null}
        title="重命名章节"
        initialValue={renamingChapter?.title ?? ''}
        placeholder="章节标题"
        onConfirm={handleRenameChapter}
        onCancel={() => setRenamingChapter(null)}
      />

      <PromptDialog
        visible={renamingVolume !== null}
        title="重命名篇"
        initialValue={renamingVolume?.title ?? ''}
        placeholder="篇名"
        onConfirm={handleRenameVolume}
        onCancel={() => setRenamingVolume(null)}
      />

      <ConfirmDialog
        visible={deletingChapter !== null}
        title={`删除《${deletingChapter?.title ?? ''}》？`}
        message="本章内容与全部快照将一并删除，无法恢复。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDeleteChapter}
        onCancel={() => setDeletingChapter(null)}
      />

      <ConfirmDialog
        visible={deletingVolume !== null}
        title={`删除「${deletingVolume?.title ?? ''}」？`}
        message="篇纲卡片将被删除，篇内章节会回到篇外，不会被删除。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDeleteVolume}
        onCancel={() => setDeletingVolume(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  actionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginLeft: 'auto',
  },
  headerSearch: {
    flex: 1,
  },
  viewToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  viewToggleBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  viewToggleBtnActive: {
    backgroundColor: colors.accent,
  },
  viewToggleText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  viewToggleTextActive: {
    color: colors.onAccent,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  filterPills: {
    flexDirection: 'row',
    flexShrink: 1,
    gap: spacing.sm,
  },
  filterPill: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  filterPillActive: {
    backgroundColor: colors.accent,
  },
  filterText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  filterTextActive: {
    color: colors.onAccent,
  },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  addButtonText: {
    color: colors.onAccent,
    fontSize: fontSize.lg,
    fontWeight: '800',
    lineHeight: 22,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  list: {
    flex: 1,
  },
  folderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  folderTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  folderTitle: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  folderCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginLeft: 2,
  },
  folderAddText: {
    color: colors.accent,
    fontSize: fontSize.lg,
    fontWeight: '800',
    paddingHorizontal: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.xs,
    paddingRight: spacing.md,
    marginBottom: spacing.sm,
  },
  handle: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  handleText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  hiddenRow: {
    height: 0,
  },
  indentedRow: {
    paddingLeft: spacing.lg,
  },
  rowBody: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  rowSummary: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  metaText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  dotSlot: {
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
