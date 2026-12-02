import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import ReorderableList, { reorderItems, useReorderableDrag } from 'react-native-reorderable-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { getDb } from '../../db/db';
import {
  createChapter,
  deleteChapter,
  listChapters,
  reorderChapters,
  updateChapterStatus,
  updateChapterTitle,
  type ChapterFilter,
} from '../../db/repos/chapters';
import {
  countCardsByCategory,
  listCategories,
} from '../../db/repos/categories';
import {
  createItem,
  deleteItemCascade,
  duplicateItem,
  listByCategory,
  prefillTemplateForCategory,
  renameItemCascade,
} from '../../db/repos/items';
import type { CategoryRow, ChapterRow, ChapterStatus, LoreItemRow } from '../../db/types';
import {
  CHAPTER_STATUS_COLOR,
  CHAPTER_STATUS_LABEL,
  CHAPTER_STATUS_OPTIONS,
  formatWordCount,
} from '../../lib/format';
import { previewText } from '../../lib/plaintext';
import type { ChaptersStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'ChapterList'>;

type Anchor = { x: number; y: number; w: number; h: number };
type Tab = 'chapters' | 'outline' | 'event';

const TABS: { key: Tab; label: string }[] = [
  { key: 'chapters', label: '章节' },
  { key: 'outline', label: '大纲' },
  { key: 'event', label: '事件' },
];

const FILTERS: { key: ChapterFilter['status']; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'draft', label: '草稿' },
  { key: 'done', label: '完成' },
  { key: 'revise', label: '待改' },
];

type RowProps = {
  chapter: ChapterRow;
  number: number;
  canReorder: boolean;
  onOpen: () => void;
  onMenu: () => void;
  onStatus: (anchor: Anchor) => void;
};

function ChapterRowView({ chapter, number, canReorder, onOpen, onMenu, onStatus }: RowProps) {
  const drag = useReorderableDrag();
  const dotRef = useRef<ComponentRef<typeof View>>(null);
  const summary = chapter.summary?.split('\n')[0];

  const openStatus = () => {
    dotRef.current?.measureInWindow((x, y, w, h) => onStatus({ x, y, w, h }));
  };

  return (
    <View style={styles.row}>
      <Pressable
        onLongPress={drag}
        delayLongPress={120}
        disabled={!canReorder}
        hitSlop={8}
        style={[styles.handle, !canReorder && styles.handleDisabled]}>
        <Text style={styles.handleText}>☰</Text>
      </Pressable>

      <Pressable style={styles.rowBody} onPress={onOpen} onLongPress={onMenu} delayLongPress={350}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {number}. {chapter.title}
        </Text>
        {summary ? (
          <Text style={styles.rowSummary} numberOfLines={1}>
            {summary}
          </Text>
        ) : null}
        <Text style={styles.metaText}>{formatWordCount(chapter.word_count)} 字</Text>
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
}

export function ChapterListScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();

  const [tab, setTab] = useState<Tab>('chapters');
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<ChapterFilter['status']>('all');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [outlineCategory, setOutlineCategory] = useState<CategoryRow | null>(null);
  const [eventCategory, setEventCategory] = useState<CategoryRow | null>(null);
  const [auxItems, setAuxItems] = useState<LoreItemRow[]>([]);

  const [menuChapter, setMenuChapter] = useState<ChapterRow | null>(null);
  const [renamingChapter, setRenamingChapter] = useState<ChapterRow | null>(null);
  const [deletingChapter, setDeletingChapter] = useState<ChapterRow | null>(null);
  const [statusChapter, setStatusChapter] = useState<ChapterRow | null>(null);
  const [statusAnchor, setStatusAnchor] = useState<Anchor | null>(null);

  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renamingItem, setRenamingItem] = useState<LoreItemRow | null>(null);
  const [deletingItem, setDeletingItem] = useState<LoreItemRow | null>(null);

  const auxCategoryId =
    tab === 'outline'
      ? outlineCategory?.id ?? null
      : tab === 'event'
        ? eventCategory?.id ?? null
        : null;

  const load = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [rows, cats, cardCounts] = await Promise.all([
      listChapters(db, bookId),
      listCategories(db, bookId),
      countCardsByCategory(db, bookId),
    ]);
    setChapters(rows);
    const outline = cats.find(c => c.placement === 'outline') ?? null;
    const event = cats.find(c => c.placement === 'event') ?? null;
    setOutlineCategory(outline);
    setEventCategory(event);
    setCounts(cardCounts);

    const activeId =
      tab === 'outline' ? outline?.id ?? null : tab === 'event' ? event?.id ?? null : null;
    setAuxItems(activeId ? await listByCategory(db, activeId) : []);
  }, [bookId, tab]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load chapters failed', error));
    }, [load]),
  );

  const switchTab = useCallback(
    (next: Tab) => {
      if (next === tab) {
        return;
      }
      setTab(next);
      setQuery('');
      setSearchOpen(false);
    },
    [tab],
  );

  const canReorder = tab === 'chapters' && statusFilter === 'all' && query.trim() === '';

  const visibleChapters = useMemo(() => {
    const term = query.trim().toLowerCase();
    return chapters.filter(chapter => {
      if (statusFilter !== 'all' && chapter.status !== statusFilter) {
        return false;
      }
      if (term) {
        return (
          chapter.title.toLowerCase().includes(term) ||
          chapter.content.toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [chapters, statusFilter, query]);

  const visibleAux = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return auxItems;
    }
    return auxItems.filter(
      item =>
        item.title.toLowerCase().includes(term) ||
        item.content_md.toLowerCase().includes(term),
    );
  }, [auxItems, query]);

  const numberById = useMemo(() => {
    const map = new Map<string, number>();
    chapters.forEach((chapter, index) => map.set(chapter.id, index + 1));
    return map;
  }, [chapters]);

  const outlineCount = outlineCategory ? counts[outlineCategory.id] ?? 0 : 0;
  const eventCount = eventCategory ? counts[eventCategory.id] ?? 0 : 0;

  const handleReorder = useCallback(
    (event: { from: number; to: number }) => {
      const next = reorderItems(chapters, event.from, event.to);
      setChapters(next);
      getDb()
        .then(db => reorderChapters(db, next.map(chapter => chapter.id)))
        .catch(error => console.log('[Moxia] reorder chapters failed', error));
    },
    [chapters],
  );

  const handleAdd = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    if (tab === 'chapters') {
      const chapter = await createChapter(db, { bookId });
      navigation.navigate('ChapterEditor', { chapterId: chapter.id });
      return;
    }
    if (!auxCategoryId) {
      return;
    }
    const skeleton = await prefillTemplateForCategory(db, auxCategoryId);
    const item = await createItem(db, { bookId, categoryId: auxCategoryId, content: skeleton });
    navigation.navigate('ItemEdit', {
      itemId: item.id,
      categoryId: auxCategoryId,
      isNew: true,
    });
  }, [bookId, tab, auxCategoryId, navigation]);

  const handleRenameChapter = useCallback(
    async (title: string) => {
      if (!renamingChapter) {
        return;
      }
      const db = await getDb();
      await updateChapterTitle(db, renamingChapter.id, title);
      setRenamingChapter(null);
      await load();
    },
    [renamingChapter, load],
  );

  const handleDeleteChapter = useCallback(async () => {
    if (!deletingChapter) {
      return;
    }
    const db = await getDb();
    await deleteChapter(db, deletingChapter.id);
    setDeletingChapter(null);
    await load();
  }, [deletingChapter, load]);

  const handleStatus = useCallback(
    async (chapter: ChapterRow, status: ChapterStatus) => {
      const db = await getDb();
      await updateChapterStatus(db, chapter.id, status);
      await load();
    },
    [load],
  );

  const handleDuplicateItem = useCallback(
    async (item: LoreItemRow) => {
      const db = await getDb();
      await duplicateItem(db, item.id);
      await load();
    },
    [load],
  );

  const handleRenameItem = useCallback(
    async (title: string) => {
      if (!renamingItem) {
        return;
      }
      const db = await getDb();
      await renameItemCascade(db, {
        id: renamingItem.id,
        bookId: renamingItem.book_id,
        oldTitle: renamingItem.title,
        newTitle: title,
      });
      setRenamingItem(null);
      await load();
    },
    [renamingItem, load],
  );

  const handleDeleteItem = useCallback(async () => {
    if (!deletingItem) {
      return;
    }
    const db = await getDb();
    await deleteItemCascade(db, { id: deletingItem.id, bookId: deletingItem.book_id });
    setDeletingItem(null);
    await load();
  }, [deletingItem, load]);

  const chapterMenuItems: ActionSheetItem[] = menuChapter
    ? [
        { label: '重命名', onPress: () => setRenamingChapter(menuChapter) },
        { label: '删除', onPress: () => setDeletingChapter(menuChapter), destructive: true },
      ]
    : [];

  const itemMenuItems: ActionSheetItem[] = menuItem
    ? [
        { label: '重命名', onPress: () => setRenamingItem(menuItem) },
        { label: '复制', onPress: () => handleDuplicateItem(menuItem) },
        { label: '删除', onPress: () => setDeletingItem(menuItem), destructive: true },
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

  const renderChapter = ({ item }: { item: ChapterRow }) => (
    <ChapterRowView
      chapter={item}
      number={numberById.get(item.id) ?? 0}
      canReorder={canReorder}
      onOpen={() => navigation.navigate('ChapterEditor', { chapterId: item.id })}
      onMenu={() => setMenuChapter(item)}
      onStatus={anchor => {
        setStatusChapter(item);
        setStatusAnchor(anchor);
      }}
    />
  );

  const renderAuxItem = ({ item }: { item: LoreItemRow }) => {
    const preview = previewText(item.content_md);
    return (
      <Pressable
        onPress={() =>
          navigation.navigate('ItemPreview', {
            itemId: item.id,
            categoryId: auxCategoryId ?? undefined,
          })
        }
        onLongPress={() => setMenuItem(item)}
        delayLongPress={350}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {item.title}
        </Text>
        {preview ? (
          <Text style={styles.cardPreview} numberOfLines={2}>
            {preview}
          </Text>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.tabs}>
        {TABS.map(item => {
          const active = item.key === tab;
          const count =
            item.key === 'chapters'
              ? chapters.length
              : item.key === 'outline'
                ? outlineCount
                : eventCount;
          return (
            <Pressable
              key={item.key}
              onPress={() => switchTab(item.key)}
              style={styles.tabItem}>
              <View style={styles.tabLabelRow}>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                  {item.label}
                </Text>
                <Text style={[styles.tabCount, active && styles.tabCountActive]}>
                  {count}
                </Text>
              </View>
              <View style={[styles.tabUnderline, active && styles.tabUnderlineActive]} />
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actionsRow}>
        {searchOpen ? (
          <>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder={tab === 'chapters' ? '搜索标题或正文' : '搜索本分类标题或正文'}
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
            {tab === 'chapters' ? (
              <View style={styles.filterPills}>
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
            ) : null}
            <View style={styles.actionsRight}>
              <Pressable onPress={() => setSearchOpen(true)} hitSlop={10}>
                <SearchIcon color={colors.textMuted} />
              </Pressable>
              <Pressable
                onPress={() => {
                  handleAdd().catch(error => console.log('[Moxia] add failed', error));
                }}
                hitSlop={10}
                style={styles.addButton}>
                <Text style={styles.addButtonText}>＋</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      {tab === 'chapters' ? (
        visibleChapters.length === 0 ? (
          <EmptyState
            title={chapters.length === 0 ? '还没有章节' : '没有匹配的章节'}
            body={chapters.length === 0 ? '点击右侧 ＋ 写下第一章。' : '换个筛选或关键词试试。'}
          />
        ) : (
          <ReorderableList
            data={visibleChapters}
            keyExtractor={item => item.id}
            renderItem={renderChapter}
            onReorder={handleReorder}
            dragEnabled={canReorder}
            style={styles.list}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: insets.bottom + spacing.xl },
            ]}
            showsVerticalScrollIndicator={false}
          />
        )
      ) : visibleAux.length === 0 ? (
        <EmptyState
          title={
            auxItems.length === 0
              ? `还没有${tab === 'outline' ? '大纲' : '事件'}卡片`
              : '没有匹配的卡片'
          }
          body={auxItems.length === 0 ? '点击右侧 ＋ 新建一张卡片。' : '换个关键词试试。'}
        />
      ) : (
        <FlatList
          data={visibleAux}
          keyExtractor={item => item.id}
          renderItem={renderAuxItem}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={menuChapter !== null}
        title={menuChapter?.title}
        items={chapterMenuItems}
        onClose={() => setMenuChapter(null)}
      />

      <ActionSheet
        visible={menuItem !== null}
        title={menuItem?.title}
        items={itemMenuItems}
        onClose={() => setMenuItem(null)}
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
        visible={renamingItem !== null}
        title="重命名卡片"
        initialValue={renamingItem?.title ?? ''}
        placeholder="卡片名称"
        onConfirm={handleRenameItem}
        onCancel={() => setRenamingItem(null)}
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
        visible={deletingItem !== null}
        title={`删除「${deletingItem?.title ?? ''}」？`}
        message="该卡片将被永久删除，无法恢复。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDeleteItem}
        onCancel={() => setDeletingItem(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingTop: spacing.sm,
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: spacing.sm,
  },
  tabLabel: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  tabLabelActive: {
    color: colors.text,
  },
  tabCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  tabCountActive: {
    color: colors.accent,
  },
  tabUnderline: {
    height: 2,
    alignSelf: 'stretch',
    backgroundColor: 'transparent',
    borderRadius: 1,
  },
  tabUnderlineActive: {
    backgroundColor: colors.accent,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
  },
  handle: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  handleDisabled: {
    opacity: 0.25,
  },
  handleText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  rowBody: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  rowTitle: {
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
    marginTop: 4,
  },
  dotSlot: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  cardPreview: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
  },
});
