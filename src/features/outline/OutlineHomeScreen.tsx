import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { GridCard } from '../../components/GridCard';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { getDb } from '../../db/db';
import { listCategories } from '../../db/repos/categories';
import { listNarrativeBeatCounts } from '../../db/repos/narrativeCatalog';
import {
  createItem,
  ensureDocumentItem,
  listByCategory,
} from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { useCardActions } from '../../hooks/useCardActions';
import { CATEGORY } from '../../lib/keys';
import { previewText } from '../../lib/plaintext';
import { EventIcon, NarrativeIcon, OutlineIcon } from '../../nav/TabIcons';
import type { OutlineStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<OutlineStackParamList, 'OutlineHome'>;

/**
 * Top-level split of the 规划 tab: 大纲 / 叙事线 / 事件.
 *   - `outline`   `placement='outline'` minus 事件 (总纲 / 篇纲 / 章纲 …)
 *   - `narrative` `placement='narrative'`
 *   - `event`     the 事件 category (`key='event'`)
 */
type Zone = 'outline' | 'narrative' | 'event';

/** One card in the two-column grid. */
type GridCell = {
  item: LoreItemRow;
  categoryId: string;
  chip: string;
  preview: string;
  searchText: string;
};

type Anchor = { x: number; y: number; w: number; h: number };

const keyExtractor = (cell: GridCell) => cell.item.id;

function makeCell(item: LoreItemRow, categoryId: string, chip: string): GridCell {
  return {
    item,
    categoryId,
    chip,
    preview: previewText(item.content_md),
    searchText: `${item.title}\n${item.content_md}`.toLowerCase(),
  };
}

/**
 * 规划 tab. A left rail of three zone icons (大纲 / 叙事 / 事件) selects the
 * zone; the whole zone renders as one two-column grid of cards. Each card shows
 * a title, a 2-line preview, and a category-name chip at the bottom. The 大纲
 * zone shows the 总纲 document + 篇纲 cards; the 叙事 zone's ＋ opens a category
 * popover. (章纲 now lives on the chapter itself, not here.)
 */
export function OutlineHomeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();
  const addRef = useRef<ComponentRef<typeof Pressable>>(null);

  const [zone, setZone] = useState<Zone>('outline');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [cells, setCells] = useState<GridCell[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [addAnchor, setAddAnchor] = useState<Anchor | null>(null);

  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const outlineCats = useMemo(
    () => categories.filter(c => c.placement === 'outline' && c.key !== CATEGORY.event),
    [categories],
  );
  const volumeCat = useMemo(
    () => outlineCats.find(c => c.key === CATEGORY.outline_volume) ?? null,
    [outlineCats],
  );
  const narrativeCats = useMemo(
    () => categories.filter(c => c.placement === 'narrative'),
    [categories],
  );
  const narrativeCardCats = useMemo(
    () => narrativeCats.filter(c => c.view === 'card'),
    [narrativeCats],
  );
  const eventCat = useMemo(
    () => categories.find(c => c.key === CATEGORY.event) ?? null,
    [categories],
  );

  const searchable = zone !== 'outline';

  const loadCells = useCallback(async () => {
    if (!bookId) {
      setCategories([]);
      setCells([]);
      return;
    }
    const db = await getDb();
    const cats = await listCategories(db, bookId);
    setCategories(cats);

    const pushDoc = async (cat: CategoryRow) => {
      const doc = await ensureDocumentItem(db, cat);
      return doc ? makeCell(doc, cat.id, cat.name) : null;
    };
    const listOf = async (cat: CategoryRow) => {
      const rows = await listByCategory(db, cat.id);
      return rows.map(item => makeCell(item, cat.id, cat.name));
    };

    const out: GridCell[] = [];
    if (zone === 'outline') {
      const scope = cats.filter(c => c.placement === 'outline' && c.key !== CATEGORY.event);
      const overall = scope.find(c => c.key === CATEGORY.outline_overall);
      const volume = scope.find(c => c.key === CATEGORY.outline_volume);
      const [overallCell, volumeCells] = await Promise.all([
        overall ? pushDoc(overall) : Promise.resolve(null),
        volume ? listOf(volume) : Promise.resolve([]),
      ]);
      if (overallCell) {
        out.push(overallCell);
      }
      out.push(...volumeCells);
    } else if (zone === 'narrative') {
      const narr = cats.filter(c => c.placement === 'narrative');
      const docCats = narr.filter(c => c.view === 'document');
      const cardCats = narr.filter(c => c.view === 'card');
      const [docCells, cardCells] = await Promise.all([
        Promise.all(docCats.map(pushDoc)),
        Promise.all(cardCats.map(listOf)),
      ]);
      for (const cell of docCells) {
        if (cell) {
          out.push(cell);
        }
      }
      const counts = await listNarrativeBeatCounts(db, bookId);
      const byLine = new Map(counts.map(row => [row.line_id, row.count]));
      for (const groupCells of cardCells) {
        for (const cell of groupCells) cell.chip += ' · ' + (byLine.get(cell.item.id) ?? 0) + ' 个事件';
        out.push(...groupCells);
      }
    } else {
      const eventCats = cats.filter(c => c.key === CATEGORY.event);
      const groups = await Promise.all(eventCats.map(listOf));
      for (const group of groups) {
        out.push(...group);
      }
    }
    setCells(out);
  }, [bookId, zone]);

  const reload = useCallback(async () => {
    await loadCells();
  }, [loadCells]);
  const cardActions = useCardActions(reload);

  useFocusEffect(
    useCallback(() => {
      loadCells().catch(error => console.log('[Moxia] load outline failed', error));
    }, [loadCells]),
  );

  const deferredQuery = useDeferredValue(query);
  const visible = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) {
      return cells;
    }
    return cells.filter(cell => cell.searchText.includes(term));
  }, [cells, deferredQuery]);

  const switchZone = useCallback(
    (next: Zone) => {
      if (next === zone) {
        return;
      }
      setZone(next);
      setQuery('');
      setSearchOpen(false);
    },
    [zone],
  );

  const handleAddTo = useCallback(
    async (categoryId: string) => {
      if (!bookId) {
        return;
      }
      const db = await getDb();
      const item = await createItem(db, { bookId, categoryId, content: '' });
      navigation.navigate('ItemEdit', { itemId: item.id, categoryId, isNew: true });
    },
    [bookId, navigation],
  );

  const openNarrativeAdd = useCallback(() => {
    addRef.current?.measureInWindow((x, y, w, h) => setAddAnchor({ x, y, w, h }));
  }, []);

  const addItems: PopoverItem[] = useMemo(
    () =>
      narrativeCardCats.map(cat => ({
        key: cat.id,
        label: cat.name,
        onPress: () => {
          handleAddTo(cat.id).catch(error =>
            console.log('[Moxia] add narrative item failed', error),
          );
        },
      })),
    [narrativeCardCats, handleAddTo],
  );

  const handleDuplicate = useCallback(
    async (item: LoreItemRow) => {
      await cardActions.duplicate(item);
    },
    [cardActions],
  );

  const handleRename = useCallback(
    async (title: string) => {
      const target = renaming;
      if (!target) {
        return;
      }
      setRenaming(null);
      await cardActions.rename(target, title);
    },
    [renaming, cardActions],
  );

  const handleDelete = useCallback(async () => {
    const target = deleting;
    if (!target) {
      return;
    }
    setDeleting(null);
    await cardActions.remove(target);
  }, [deleting, cardActions]);

  const menuItems: ActionSheetItem[] = menuItem
    ? [
        { label: '重命名', onPress: () => setRenaming(menuItem) },
        { label: '复制', onPress: () => handleDuplicate(menuItem) },
        { label: '删除', onPress: () => setDeleting(menuItem), destructive: true },
      ]
    : [];

  const renderCell = useCallback(
    ({ item: cell }: { item: GridCell }) => (
      <GridCard
        title={cell.item.title}
        preview={cell.preview}
        chip={cell.chip}
        onPress={() =>
          navigation.navigate('ItemPreview', {
            itemId: cell.item.id,
            categoryId: cell.categoryId,
          })
        }
        onLongPress={() => setMenuItem(cell.item)}
      />
    ),
    [navigation],
  );

  const emptyTitle =
    zone === 'outline' ? '还没有大纲' : zone === 'narrative' ? '还没有叙事线' : '还没有事件';
  const emptyBody =
    zone === 'outline'
      ? '这本书没有大纲分类，可在设定页新建分类并设为大纲。'
      : zone === 'narrative'
        ? '这本书没有叙事线分类。'
        : '这本书没有事件分类。';

  const addCategoryId =
    zone === 'outline'
      ? volumeCat?.id
      : zone === 'event'
        ? eventCat?.id
        : undefined;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.actionsRow}>
        {searchOpen && searchable ? (
          <>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索本区标题或正文"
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
            <View style={styles.zoneToggle}>
              <Pressable
                onPress={() => switchZone('outline')}
                hitSlop={8}
                style={({ pressed }) => [styles.zoneButton, pressed && styles.zoneTogglePressed]}
                accessibilityRole="button"
                accessibilityLabel="大纲">
                {width >= 420 ? <OutlineIcon
                  color={zone === 'outline' ? colors.accent : colors.textMuted}
                  size={20}
                  focused={zone === 'outline'}
                /> : null}
                <Text style={[styles.zoneLabel, zone === 'outline' && styles.zoneActive]}>大纲</Text>
              </Pressable>
              <Pressable
                onPress={() => switchZone('narrative')}
                hitSlop={8}
                style={({ pressed }) => [styles.zoneButton, pressed && styles.zoneTogglePressed]}
                accessibilityRole="button"
                accessibilityLabel="叙事线">
                {width >= 420 ? <NarrativeIcon
                  color={zone === 'narrative' ? colors.accent : colors.textMuted}
                  size={20}
                  focused={zone === 'narrative'}
                /> : null}
                <Text style={[styles.zoneLabel, zone === 'narrative' && styles.zoneActive]}>叙事</Text>
              </Pressable>
              <Pressable
                onPress={() => switchZone('event')}
                hitSlop={8}
                style={({ pressed }) => [styles.zoneButton, pressed && styles.zoneTogglePressed]}
                accessibilityRole="button"
                accessibilityLabel="事件">
                {width >= 420 ? <EventIcon
                  color={zone === 'event' ? colors.accent : colors.textMuted}
                  size={20}
                  focused={zone === 'event'}
                /> : null}
                <Text style={[styles.zoneLabel, zone === 'event' && styles.zoneActive]}>事件</Text>
              </Pressable>
            </View>
            <View style={styles.actionsRight}>
              {searchable ? (
                <Pressable onPress={() => setSearchOpen(true)} hitSlop={10}>
                  <SearchIcon color={colors.textMuted} />
                </Pressable>
              ) : null}
              {zone === 'narrative' ? (
                <Pressable
                  ref={addRef}
                  onPress={openNarrativeAdd}
                  hitSlop={10}
                  style={styles.addButton}>
                  <Text style={styles.addButtonText}>＋</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() =>
                    addCategoryId &&
                    handleAddTo(addCategoryId).catch(error =>
                      console.log('[Moxia] add outline item failed', error),
                    )
                  }
                  hitSlop={10}
                  style={styles.addButton}>
                  <Text style={styles.addButtonText}>＋</Text>
                </Pressable>
              )}
            </View>
          </>
        )}
      </View>

      {visible.length === 0 ? (
        <EmptyState
          title={query.trim() ? '没有匹配的卡片' : emptyTitle}
          body={query.trim() ? '换个关键词试试。' : emptyBody}
        />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={keyExtractor}
          renderItem={renderCell}
          key={width < 380 ? 'one' : 'two'}
          numColumns={width < 380 ? 1 : 2}
          columnWrapperStyle={width < 380 ? undefined : styles.row}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <Popover
        visible={addAnchor !== null}
        items={addItems}
        onClose={() => setAddAnchor(null)}
        top={addAnchor ? addAnchor.y + addAnchor.h + 6 : 0}
        right={
          addAnchor
            ? Math.max(spacing.lg, width - (addAnchor.x + addAnchor.w))
            : spacing.lg
        }
      />

      <ActionSheet
        visible={menuItem !== null}
        items={menuItems}
        onClose={() => setMenuItem(null)}
      />

      <PromptDialog
        visible={renaming !== null}
        title="重命名卡片"
        initialValue={renaming?.title ?? ''}
        placeholder="卡片名称"
        onConfirm={handleRename}
        onCancel={() => setRenaming(null)}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.title ?? ''}」？`}
        message="该卡片将被永久删除，无法恢复。"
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
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 36 + spacing.md * 2,
  },
  actionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginLeft: 'auto',
  },
  zoneToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  zoneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  zoneLabel: { color: colors.textMuted, fontSize: fontSize.xs },
  zoneActive: { color: colors.accent, fontWeight: '700' },
  zoneTogglePressed: {
    opacity: 0.7,
  },
  headerSearch: {
    flex: 1,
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
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  row: {
    gap: spacing.sm,
  },
});
