import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import ReorderableList, { reorderItems, useReorderableDrag } from 'react-native-reorderable-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { getDb } from '../../db/db';
import { getBook } from '../../db/repos/books';
import {
  createChapter,
  deleteChapter,
  listChapters,
  reorderChapters,
  updateChapterStatus,
  updateChapterTitle,
  type ChapterFilter,
} from '../../db/repos/chapters';
import type { ChapterRow, ChapterStatus } from '../../db/types';
import {
  CHAPTER_STATUS_COLOR,
  CHAPTER_STATUS_LABEL,
  CHAPTER_STATUS_OPTIONS,
  formatWordCount,
} from '../../lib/format';
import type { ChaptersStackParamList, RootStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'ChapterList'>;

type Anchor = { x: number; y: number; w: number; h: number };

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
  const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();

  const [bookTitle, setBookTitle] = useState('');
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<ChapterFilter['status']>('all');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [menuChapter, setMenuChapter] = useState<ChapterRow | null>(null);
  const [renaming, setRenaming] = useState<ChapterRow | null>(null);
  const [deleting, setDeleting] = useState<ChapterRow | null>(null);
  const [statusChapter, setStatusChapter] = useState<ChapterRow | null>(null);
  const [statusAnchor, setStatusAnchor] = useState<Anchor | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [book, rows] = await Promise.all([getBook(db, bookId), listChapters(db, bookId)]);
    setBookTitle(book?.title ?? '');
    setChapters(rows);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load chapters failed', error));
    }, [load]),
  );

  const canReorder = statusFilter === 'all' && query.trim() === '';

  const visible = useMemo(() => {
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

  const numberById = useMemo(() => {
    const map = new Map<string, number>();
    chapters.forEach((chapter, index) => map.set(chapter.id, index + 1));
    return map;
  }, [chapters]);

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
    const chapter = await createChapter(db, { bookId });
    navigation.navigate('ChapterEditor', { chapterId: chapter.id });
  }, [bookId, navigation]);

  const handleRename = useCallback(
    async (title: string) => {
      if (!renaming) {
        return;
      }
      const db = await getDb();
      await updateChapterTitle(db, renaming.id, title);
      setRenaming(null);
      await load();
    },
    [renaming, load],
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    await deleteChapter(db, deleting.id);
    setDeleting(null);
    await load();
  }, [deleting, load]);

  const handleStatus = useCallback(
    async (chapter: ChapterRow, status: ChapterStatus) => {
      const db = await getDb();
      await updateChapterStatus(db, chapter.id, status);
      await load();
    },
    [load],
  );

  const menuItems: ActionSheetItem[] = menuChapter
    ? [
        { label: '重命名', onPress: () => setRenaming(menuChapter) },
        { label: '删除', onPress: () => setDeleting(menuChapter), destructive: true },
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

  const renderItem = ({ item }: { item: ChapterRow }) => (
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

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <Pressable onPress={() => rootNavigation.navigate('Shelf')} hitSlop={10}>
          <Text style={styles.shelfLink}>‹ 书架</Text>
        </Pressable>
        {searchOpen ? (
          <SearchInput
            value={query}
            onChangeText={setQuery}
            placeholder="搜索标题或正文"
            autoFocus
            style={styles.headerSearch}
          />
        ) : (
          <Text style={styles.bookTitle} numberOfLines={1}>
            {bookTitle || '章节'}
          </Text>
        )}
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              if (searchOpen) {
                setQuery('');
              }
              setSearchOpen(open => !open);
            }}
            hitSlop={10}>
            <SearchIcon color={searchOpen ? colors.accent : colors.textMuted} />
          </Pressable>
        </View>
      </View>

      <View style={styles.filters}>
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
        <Pressable onPress={handleAdd} hitSlop={10} style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      {visible.length === 0 ? (
        <EmptyState
          title={chapters.length === 0 ? '还没有章节' : '没有匹配的章节'}
          body={chapters.length === 0 ? '点击上方 ＋ 写下第一章。' : '换个筛选或关键词试试。'}
          primaryLabel={chapters.length === 0 ? '新建章节' : undefined}
          onPrimary={chapters.length === 0 ? handleAdd : undefined}
        />
      ) : (
        <ReorderableList
          data={visible}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          onReorder={handleReorder}
          dragEnabled={canReorder}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={menuChapter !== null}
        title={menuChapter?.title}
        items={menuItems}
        onClose={() => setMenuChapter(null)}
      />

      <Popover
        visible={statusChapter !== null && statusAnchor !== null}
        items={statusItems}
        onClose={closeStatus}
        top={statusAnchor ? statusAnchor.y + statusAnchor.h + 6 : 0}
        right={statusAnchor ? Math.max(spacing.lg, width - (statusAnchor.x + statusAnchor.w)) : spacing.lg}
      />

      <PromptDialog
        visible={renaming !== null}
        title="重命名章节"
        initialValue={renaming?.title ?? ''}
        placeholder="章节标题"
        onConfirm={handleRename}
        onCancel={() => setRenaming(null)}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除《${deleting?.title ?? ''}》？`}
        message="本章内容与全部快照将一并删除，无法恢复。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  shelfLink: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  bookTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  headerSearch: {
    flex: 1,
  },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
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
});
