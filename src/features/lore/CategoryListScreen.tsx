import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { CategorySheet } from './CategorySheet';
import { CategoryIcon } from '../../components/CategoryIcon';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { TopTabBar } from '../../components/TopTabBar';
import { PinIcon } from '../../components/PinIcon';
import { GridCard } from '../../components/GridCard';
import { getDb } from '../../db/db';
import {
  deleteCategory,
  getCategory,
  listLoreCategories,
  listLoreDocuments,
  updateCategory,
  type LoreDocumentEntry,
} from '../../db/repos/categories';
import {
  getLoreActiveCategoryId,
  setLoreActiveCategoryId,
} from '../../db/repos/settings';
import {
  createItem,
  ensureDocumentItem,
  listByCategory,
  renameItemCascade,
  setPinned,
} from '../../db/repos/items';
import { getBook } from '../../db/repos/books';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { CATEGORY } from '../../lib/keys';
import { previewText } from '../../lib/plaintext';
import { buildCategoryGeneratePrefill } from '../../ai';
import type { LoreStackParamList, TabParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { useCardActions } from '../../hooks/useCardActions';
import { colors, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'CategoryList'>;
type Route = RouteProp<LoreStackParamList, 'CategoryList'>;

type Anchor = { x: number; y: number; w: number; h: number };

/** Synthetic tab that aggregates every single-document lore category. */
const DOCS_TAB_ID = '__docs__';

const itemKeyExtractor = (item: LoreItemRow) => item.id;
const docKeyExtractor = (entry: LoreDocumentEntry) => entry.itemId ?? entry.categoryId;
const PIN_LEADING = <PinIcon color={colors.accent} size={13} />;

const DOCS_TAB = { id: DOCS_TAB_ID, name: '文档', icon: 'file' };

export function CategoryListScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();
  const addRef = useRef<ComponentRef<typeof Pressable>>(null);

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [docEntries, setDocEntries] = useState<LoreDocumentEntry[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    route.params?.categoryId ?? '',
  );
  const activeCategoryIdRef = useRef(activeCategoryId);
  const loadVersion = useRef(0);
  activeCategoryIdRef.current = activeCategoryId;
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [generatorTarget, setGeneratorTarget] = useState<{
    prefill: string;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const [addAnchor, setAddAnchor] = useState<Anchor | null>(null);
  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const [docMenu, setDocMenu] = useState<LoreDocumentEntry | null>(null);
  const [docRenaming, setDocRenaming] = useState<LoreDocumentEntry | null>(null);
  const [docDeleting, setDocDeleting] = useState<LoreDocumentEntry | null>(null);

  // Card-type categories only; document categories are aggregated under 文档.
  const cardCats = useMemo(
    () => categories.filter(c => c.view === 'card'),
    [categories],
  );
  const tabRows = useMemo(() => [DOCS_TAB, ...cardCats], [cardCats]);
  const isDocsTab = activeCategoryId === DOCS_TAB_ID;

  // Only document categories with a backing card are listed; the built-in
  // 作品/世界观 categories surface as add-options when still missing.
  const deferredQuery = useDeferredValue(query);
  const visibleDocs = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    return docEntries.filter(entry => entry.itemId && (!term ||
      [entry.title, entry.categoryName, entry.contentMd].some(text => text.toLowerCase().includes(term))));
  }, [docEntries, deferredQuery]);
  const missingBuiltins = useMemo(
    () =>
      docEntries.filter(
        entry =>
          entry.itemId === null &&
          (entry.key === CATEGORY.work || entry.key === CATEGORY.world),
      ),
    [docEntries],
  );

  const load = useCallback(
    async (overrideCategoryId?: string) => {
      const request = ++loadVersion.current;
      const db = await getDb();
      const cats = bookId ? await listLoreCategories(db, bookId) : [];
      const cardIds = new Set(cats.filter(c => c.view === 'card').map(c => c.id));
      const docIds = new Set(cats.filter(c => c.view === 'document').map(c => c.id));
      const valid = new Set<string>([DOCS_TAB_ID, ...cardIds]);
      const normalize = (id: string) => (docIds.has(id) ? DOCS_TAB_ID : id);
      const remembered = bookId ? await getLoreActiveCategoryId(db, bookId) : null;
      if (request !== loadVersion.current) return;
      const requested = overrideCategoryId ?? activeCategoryIdRef.current;

      let resolvedId = '';
      if (requested) {
        const next = normalize(requested);
        if (valid.has(next)) {
          resolvedId = next;
        }
      }
      if (!resolvedId && remembered) {
        const next = normalize(remembered);
        if (valid.has(next)) {
          resolvedId = next;
        }
      }
      if (!resolvedId) {
        resolvedId = DOCS_TAB_ID;
      }

      setCategories(cats);
      if (resolvedId !== activeCategoryIdRef.current) {
        setActiveCategoryId(resolvedId);
      }
      if (bookId && resolvedId !== remembered) {
        setLoreActiveCategoryId(db, bookId, resolvedId).catch(error =>
          console.log('[Moxia] remember lore category failed', error),
        );
      }

      if (resolvedId === DOCS_TAB_ID) {
        // Lore documents (作品 / 世界观) are user-created on demand; categories
        // without a backing card simply don't show until the user adds them.
        const documents = bookId ? await listLoreDocuments(db, bookId) : [];
        if (request !== loadVersion.current) return;
        setDocEntries(documents);
        setItems([]);
        setGeneratorTarget(null);
        return;
      }

      setDocEntries([]);
      const cat = cats.find(c => c.id === resolvedId) ?? null;
      setGeneratorTarget(cat ? { prefill: buildCategoryGeneratePrefill(cat) } : null);
      if (cat && resolvedId) {
        const rows = await listByCategory(db, resolvedId);
        if (request === loadVersion.current) setItems(rows);
      } else {
        setItems([]);
      }
    },
    [bookId],
  );

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load category failed', error));
    }, [load]),
  );

  const switchCategory = useCallback(
    (id: string) => {
      if (id === activeCategoryIdRef.current) {
        return;
      }
      setActiveCategoryId(id);
      setItems([]);
      setGeneratorTarget(null);
      setQuery('');
      load(id).catch(error => console.log('[Moxia] load category failed', error));
    },
    [load],
  );

  // Precompute previews + lowercase search text once per loaded item list.
  const itemMetaById = useMemo(() => {
    const map = new Map<string, { preview: string; search: string }>();
    for (const item of items) {
      map.set(item.id, {
        preview: previewText(item.content_md),
        search: `${item.title}\n${item.content_md}`.toLowerCase(),
      });
    }
    return map;
  }, [items]);

  const visible = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) {
      return items;
    }
    return items.filter(item => (itemMetaById.get(item.id)?.search ?? '').includes(term));
  }, [items, deferredQuery, itemMetaById]);

  const handleAdd = useCallback(async () => {
    if (!bookId || !activeCategoryId) {
      return;
    }
    const db = await getDb();
    const item = await createItem(db, { bookId, categoryId: activeCategoryId, content: '' });
    navigation.navigate('ItemEdit', { itemId: item.id, categoryId: activeCategoryId, isNew: true });
  }, [bookId, activeCategoryId, navigation]);

  const handleAddDocument = useCallback(() => {
    navigation.navigate('CategoryEdit', { mode: 'document' });
  }, [navigation]);

  /** Create one of the missing built-in documents (作品/世界观) and open it. */
  const handleAddBuiltinDoc = useCallback(
    async (entry: LoreDocumentEntry) => {
      if (!bookId) {
        return;
      }
      const db = await getDb();
      const cat = await getCategory(db, entry.categoryId);
      if (!cat) {
        return;
      }
      const title =
        entry.key === CATEGORY.work
          ? (await getBook(db, bookId))?.title ?? cat.name
          : cat.name;
      const item = await ensureDocumentItem(db, cat, { title });
      if (!item) {
        return;
      }
      navigation.navigate('ItemEdit', { itemId: item.id, categoryId: cat.id });
    },
    [bookId, navigation],
  );

  const cardActions = useCardActions(load);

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

  const handlePin = useCallback(async (item: LoreItemRow) => {
    const db = await getDb();
    const nextPinned = item.pinned === 1 ? 0 : 1;
    await setPinned(db, item.id, nextPinned);
    setItems(prev =>
      prev.map(row => (row.id === item.id ? { ...row, pinned: nextPinned } : row)),
    );
  }, []);

  const handleDelete = useCallback(async () => {
    const target = deleting;
    if (!target) {
      return;
    }
    setDeleting(null);
    await cardActions.remove(target);
  }, [deleting, cardActions]);

  const handleDocRename = useCallback(
    async (title: string) => {
      const target = docRenaming;
      if (!target) {
        return;
      }
      const db = await getDb();
      if (target.itemId) {
        await renameItemCascade(db, { id: target.itemId, newTitle: title });
      }
      // Custom document categories also track their card title as the name.
      if (target.key === null) {
        await updateCategory(db, target.categoryId, { name: title });
      }
      setDocRenaming(null);
      await load();
    },
    [docRenaming, load],
  );

  const handleDocDelete = useCallback(async () => {
    const target = docDeleting;
    if (!target) {
      return;
    }
    const db = await getDb();
    await deleteCategory(db, target.categoryId);
    setDocDeleting(null);
    await load();
  }, [docDeleting, load]);

  const openAddPopover = useCallback(() => {
    addRef.current?.measureInWindow((x, y, w, h) => setAddAnchor({ x, y, w, h }));
  }, []);

  const cardAddItems: PopoverItem[] = [
    {
      key: 'new',
      label: '新建卡片',
      onPress: () => {
        handleAdd().catch(error => console.log('[Moxia] add item failed', error));
      },
    },
    {
      key: 'ai',
      label: 'AI 生成',
      disabled: !generatorTarget,
      onPress: () => {
        if (!generatorTarget) {
          return;
        }
        navigation
          .getParent<BottomTabNavigationProp<TabParamList>>()
          ?.navigate('Ai', { prefill: generatorTarget.prefill });
      },
    },
  ];

  // 文档 tab: offer the still-missing built-in documents, plus "new document".
  const docAddItems: PopoverItem[] = [
    ...missingBuiltins.map(entry => ({
      key: `builtin-${entry.categoryId}`,
      label: entry.categoryName,
      onPress: () => {
        handleAddBuiltinDoc(entry).catch(error =>
          console.log('[Moxia] add builtin doc failed', error),
        );
      },
    })),
    {
      key: 'new-doc',
      label: '新建文档',
      onPress: handleAddDocument,
    },
  ];

  /** ＋ button: docs tab with missing built-ins opens a menu, else defaults. */
  const handleAddPress = useCallback(() => {
    if (!isDocsTab) {
      openAddPopover();
      return;
    }
    if (missingBuiltins.length === 0) {
      handleAddDocument();
      return;
    }
    openAddPopover();
  }, [isDocsTab, missingBuiltins.length, openAddPopover, handleAddDocument]);

  const menuItems: ActionSheetItem[] = menuItem
    ? [
        {
          label: menuItem.pinned === 1 ? '取消置顶' : '置顶',
          onPress: () => {
            handlePin(menuItem).catch(error => console.log('[Moxia] pin item failed', error));
          },
        },
        { label: '重命名', onPress: () => setRenaming(menuItem) },
        { label: '复制', onPress: () => handleDuplicate(menuItem) },
        { label: '删除', onPress: () => setDeleting(menuItem), destructive: true },
      ]
    : [];

  const docMenuItems: ActionSheetItem[] = docMenu
    ? [
        { label: '重命名', onPress: () => setDocRenaming(docMenu) },
        {
          label: '设置',
          onPress: () => navigation.navigate('CategoryEdit', { categoryId: docMenu.categoryId }),
        },
        ...(docMenu.key === null
          ? [
              {
                label: '删除',
                onPress: () => setDocDeleting(docMenu),
                destructive: true,
              } as ActionSheetItem,
            ]
          : []),
      ]
    : [];

  const openDocument = useCallback(
    (entry: LoreDocumentEntry) => {
      if (entry.itemId) {
        navigation.navigate('ItemPreview', {
          itemId: entry.itemId,
          categoryId: entry.categoryId,
          docSettings: true,
        });
      }
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: { item: LoreItemRow }) => (
      <GridCard
        title={item.title}
        preview={itemMetaById.get(item.id)?.preview ?? ''}
        leading={item.pinned === 1 ? PIN_LEADING : undefined}
        onPress={() =>
          navigation.navigate('ItemPreview', { itemId: item.id, categoryId: activeCategoryId })
        }
        onLongPress={() => setMenuItem(item)}
      />
    ),
    [itemMetaById, navigation, activeCategoryId],
  );

  const docMetaByCategoryId = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of docEntries) {
      map.set(entry.categoryId, previewText(entry.contentMd));
    }
    return map;
  }, [docEntries]);

  const renderDocItem = useCallback(
    ({ item }: { item: LoreDocumentEntry }) => (
      <GridCard
        title={item.title}
        preview={docMetaByCategoryId.get(item.categoryId) ?? ''}
        leading={<CategoryIcon name={item.icon || 'file'} size={13} color={colors.accent} />}
        chip={item.categoryName}
        onPress={() => openDocument(item)}
        onLongPress={() => setDocMenu(item)}
      />
    ),
    [docMetaByCategoryId, openDocument],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <TopTabBar
        tabs={tabRows}
        activeId={activeCategoryId}
        onChange={switchCategory}
        onExpand={() => setCategoriesOpen(true)}
        query={query}
        onQuery={setQuery}
        placeholder={isDocsTab ? '搜索文档标题或正文' : '搜索本分类标题或正文'}
        addRef={addRef}
        onAdd={handleAddPress}
        addLabel={isDocsTab ? '新建文档' : '新建卡片'}
      />
      <CategorySheet
        visible={categoriesOpen}
        tabs={tabRows}
        activeId={activeCategoryId}
        onClose={() => setCategoriesOpen(false)}
        onSelect={switchCategory}
        onAdd={() => navigation.navigate('CategoryEdit', {})}
        onEdit={activeCategoryId && !isDocsTab
          ? () => navigation.navigate('CategoryEdit', { categoryId: activeCategoryId })
          : undefined}
      />

      {isDocsTab ? (
        visibleDocs.length === 0 ? (
          <EmptyState
            title={query.trim() ? '没有匹配的文档' : '还没有文档'}
            body={query.trim() ? '换个关键词试试。' : '点击右上角 ＋ 新建一篇文档。'}
          />
        ) : (
          <FlatList
            data={visibleDocs}
            keyExtractor={docKeyExtractor}
            renderItem={renderDocItem}
            numColumns={2}
            columnWrapperStyle={styles.row}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: insets.bottom + spacing.xl },
            ]}
            showsVerticalScrollIndicator={false}
          />
        )
      ) : (
        visible.length === 0 ? (
          <EmptyState
            title={items.length === 0 ? '还没有卡片' : '没有匹配的卡片'}
            body={items.length === 0 ? '点击右上角 ＋ 新建一张卡片。' : '换个关键词试试。'}
          />
        ) : (
          <FlatList
            data={visible}
            keyExtractor={itemKeyExtractor}
            renderItem={renderItem}
            numColumns={2}
            columnWrapperStyle={styles.row}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: insets.bottom + spacing.xl },
            ]}
            showsVerticalScrollIndicator={false}
          />
        )
      )}

      <Popover
        visible={addAnchor !== null}
        items={isDocsTab ? docAddItems : cardAddItems}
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

      <ActionSheet
        visible={docMenu !== null}
        items={docMenuItems}
        onClose={() => setDocMenu(null)}
      />

      <PromptDialog
        visible={renaming !== null}
        title="重命名卡片"
        initialValue={renaming?.title ?? ''}
        placeholder="卡片名称"
        onConfirm={handleRename}
        onCancel={() => setRenaming(null)}
      />

      <PromptDialog
        visible={docRenaming !== null}
        title="重命名文档"
        initialValue={docRenaming?.title ?? ''}
        placeholder="文档名称"
        onConfirm={handleDocRename}
        onCancel={() => setDocRenaming(null)}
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

      <ConfirmDialog
        visible={docDeleting !== null}
        title={`删除「${docDeleting?.title ?? ''}」？`}
        message="该文档及其分类将被永久删除，无法恢复。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDocDelete}
        onCancel={() => setDocDeleting(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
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
