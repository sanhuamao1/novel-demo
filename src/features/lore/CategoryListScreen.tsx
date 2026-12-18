import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import {
  ADD_TAB_ID,
  CategoryTabs,
  type TabAnchor,
  type TabItem,
} from '../../components/CategoryTabs';
import { CategoryIcon } from '../../components/CategoryIcon';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { useToast } from '../../components/Toast';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { CardsIcon, RelationIcon } from '../../components/ViewModeIcon';
import { PinIcon } from '../../components/PinIcon';
import { RefPopover } from '../../components/RefPopover';
import { RelationGraph, type GraphNode } from '../../components/RelationGraph';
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
import {
  setGraphLayout as saveGraphLayout,
  setRelationsText,
} from '../../db/repos/relations';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { CATEGORY } from '../../lib/keys';
import { parseGraphLayout, type Pt } from '../../lib/graphLayout';
import { previewText } from '../../lib/plaintext';
import { buildCategoryGeneratePrefill } from '../../lib/categoryPrompt';
import type { RelDir, Relation, RelationConfig } from '../../lib/relations';
import {
  addRelationText,
  normalizeRelationText,
  parseRelations,
  removeRelationText,
  serializeRelations,
  setRelationDescText,
} from '../../lib/relations';
import type { LoreStackParamList, TabParamList } from '../../nav/types';
import { SettingsIcon } from '../../nav/TabIcons';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { useCardActions } from '../../hooks/useCardActions';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'CategoryList'>;
type Route = RouteProp<LoreStackParamList, 'CategoryList'>;

type ViewMode = 'cards' | 'relations';
type Anchor = { x: number; y: number; w: number; h: number };

/** Synthetic tab that aggregates every single-document lore category. */
const DOCS_TAB_ID = '__docs__';

const itemKeyExtractor = (item: LoreItemRow) => item.id;
const docKeyExtractor = (entry: LoreDocumentEntry) => entry.itemId ?? entry.categoryId;
const PIN_LEADING = <PinIcon color={colors.accent} size={13} />;

/** A stand-in category so `CategoryTabs` can render the 文档 aggregate tab. */
const DOCS_TAB: CategoryRow = {
  id: DOCS_TAB_ID,
  book_id: null,
  name: '文档',
  icon: 'file',
  placement: 'lore',
  view: 'document',
  enable_relation: 0,
  rel_forward: 0,
  rel_both: 0,
  rel_own: 0,
  rel_desc: 0,
  relations_text: '',
  graph_layout_json: '{}',
  card_template_id: null,
  key: null,
  sort: -1,
  created_at: 0,
  updated_at: 0,
};

export function CategoryListScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const addRef = useRef<ComponentRef<typeof Pressable>>(null);

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [docEntries, setDocEntries] = useState<LoreDocumentEntry[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    route.params?.categoryId ?? '',
  );
  const activeCategoryIdRef = useRef(activeCategoryId);
  activeCategoryIdRef.current = activeCategoryId;
  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [generatorTarget, setGeneratorTarget] = useState<{
    prefill: string;
  } | null>(null);
  const [view, setView] = useState<ViewMode>('cards');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [moreAnchor, setMoreAnchor] = useState<TabAnchor | null>(null);
  const [moreHidden, setMoreHidden] = useState<TabItem[]>([]);

  const [addAnchor, setAddAnchor] = useState<Anchor | null>(null);
  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const [docMenu, setDocMenu] = useState<LoreDocumentEntry | null>(null);
  const [docRenaming, setDocRenaming] = useState<LoreDocumentEntry | null>(null);
  const [docDeleting, setDocDeleting] = useState<LoreDocumentEntry | null>(null);

  const [relationText, setRelationText] = useState('');
  const [graphLayout, setGraphLayout] = useState<Record<string, Pt>>({});
  const [relayoutNonce, setRelayoutNonce] = useState(0);
  const [graphLocked, setGraphLocked] = useState(true);
  const [nodePopover, setNodePopover] = useState<{
    id: string;
    name: string;
    content: string;
  } | null>(null);

  const relationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRelationRef = useRef<{ categoryId: string; text: string } | null>(null);
  const pendingLayoutRef = useRef<{
    categoryId: string;
    layout: Record<string, Pt>;
  } | null>(null);

  const flushRelations = useCallback(async () => {
    if (relationTimerRef.current) {
      clearTimeout(relationTimerRef.current);
      relationTimerRef.current = null;
    }
    const pending = pendingRelationRef.current;
    pendingRelationRef.current = null;
    if (!pending) {
      return;
    }
    try {
      const db = await getDb();
      await setRelationsText(db, pending.categoryId, pending.text);
    } catch (error) {
      console.log('[Moxia] save relations failed', error);
    }
  }, []);

  const flushLayout = useCallback(async () => {
    if (layoutTimerRef.current) {
      clearTimeout(layoutTimerRef.current);
      layoutTimerRef.current = null;
    }
    const pending = pendingLayoutRef.current;
    pendingLayoutRef.current = null;
    if (!pending) {
      return;
    }
    try {
      const db = await getDb();
      await saveGraphLayout(db, pending.categoryId, pending.layout);
    } catch (error) {
      console.log('[Moxia] save graph layout failed', error);
    }
  }, []);

  const scheduleRelationSave = useCallback(
    (categoryId: string, text: string) => {
      pendingRelationRef.current = { categoryId, text };
      if (relationTimerRef.current) {
        clearTimeout(relationTimerRef.current);
      }
      relationTimerRef.current = setTimeout(() => {
        relationTimerRef.current = null;
        flushRelations().catch(error => console.log('[Moxia] flush relations failed', error));
      }, 500);
    },
    [flushRelations],
  );

  const scheduleLayoutSave = useCallback(
    (categoryId: string, layout: Record<string, Pt>) => {
      pendingLayoutRef.current = { categoryId, layout };
      if (layoutTimerRef.current) {
        clearTimeout(layoutTimerRef.current);
      }
      layoutTimerRef.current = setTimeout(() => {
        layoutTimerRef.current = null;
        flushLayout().catch(error => console.log('[Moxia] flush layout failed', error));
      }, 300);
    },
    [flushLayout],
  );

  useEffect(() => {
    return () => {
      flushRelations().catch(error => console.log('[Moxia] flush relations failed', error));
      flushLayout().catch(error => console.log('[Moxia] flush layout failed', error));
    };
  }, [flushRelations, flushLayout]);

  // Card-type categories only; document categories are aggregated under 文档.
  const cardCats = useMemo(
    () => categories.filter(c => c.view === 'card'),
    [categories],
  );
  const tabRows = useMemo<CategoryRow[]>(() => [DOCS_TAB, ...cardCats], [cardCats]);
  const isDocsTab = activeCategoryId === DOCS_TAB_ID;

  // Only document categories with a backing card are listed; the built-in
  // 作品/世界观 categories surface as add-options when still missing.
  const visibleDocs = useMemo(
    () => docEntries.filter(entry => entry.itemId !== null),
    [docEntries],
  );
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
      const db = await getDb();
      const cats = bookId ? await listLoreCategories(db, bookId) : [];
      const cardIds = new Set(cats.filter(c => c.view === 'card').map(c => c.id));
      const docIds = new Set(cats.filter(c => c.view === 'document').map(c => c.id));
      const valid = new Set<string>([DOCS_TAB_ID, ...cardIds]);
      const normalize = (id: string) => (docIds.has(id) ? DOCS_TAB_ID : id);
      const remembered = bookId ? await getLoreActiveCategoryId(db, bookId) : null;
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
        setDocEntries(bookId ? await listLoreDocuments(db, bookId) : []);
        setCategory(null);
        setItems([]);
        setRelationText('');
        setGraphLayout({});
        setGeneratorTarget(null);
        setView('cards');
        return;
      }

      setDocEntries([]);
      const cat = cats.find(c => c.id === resolvedId) ?? null;
      setCategory(cat);
      setRelationText(cat?.relations_text ?? '');
      setGraphLayout(parseGraphLayout(cat?.graph_layout_json));
      setGeneratorTarget(cat ? { prefill: buildCategoryGeneratePrefill(cat) } : null);
      if (cat && resolvedId) {
        setItems(await listByCategory(db, resolvedId));
      } else {
        setItems([]);
      }
      if (cat && cat.enable_relation !== 1) {
        setView('cards');
      }
    },
    [bookId],
  );

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load category failed', error));
      return () => {
        flushRelations().catch(error => console.log('[Moxia] flush relations failed', error));
        flushLayout().catch(error => console.log('[Moxia] flush layout failed', error));
      };
    }, [load, flushRelations, flushLayout]),
  );

  const switchCategory = useCallback(
    (id: string) => {
      if (id === activeCategoryIdRef.current) {
        return;
      }
      flushRelations().catch(error => console.log('[Moxia] flush relations failed', error));
      flushLayout().catch(error => console.log('[Moxia] flush layout failed', error));
      setActiveCategoryId(id);
      setView('cards');
      setNodePopover(null);
      setQuery('');
      setSearchOpen(false);
      load(id).catch(error => console.log('[Moxia] load category failed', error));
    },
    [load, flushLayout, flushRelations],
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

  const deferredQuery = useDeferredValue(query);
  const visible = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) {
      return items;
    }
    return items.filter(item => (itemMetaById.get(item.id)?.search ?? '').includes(term));
  }, [items, deferredQuery, itemMetaById]);

  const relationConfig = useMemo<RelationConfig>(
    () => ({
      forward: category?.rel_forward === 1,
      both: category?.rel_both === 1,
      own: category?.rel_own === 1,
      desc: category?.rel_desc === 1,
    }),
    [category],
  );

  const graphNodes = useMemo<GraphNode[]>(
    () => items.map(item => ({ id: item.id, label: item.title })),
    [items],
  );
  const itemNameById = useMemo(
    () => new Map(items.map(item => [item.id, item.title])),
    [items],
  );
  const parsedRelations = useMemo(() => parseRelations(relationText), [relationText]);
  const hasOwnRelation = useMemo(
    () => parsedRelations.relations.some(relation => relation.dir === 'own'),
    [parsedRelations],
  );
  const graphLayoutKind = hasOwnRelation
    ? 'containment'
    : category?.rel_forward === 1 && category?.rel_both === 0
      ? 'bfs'
      : 'ring';
  const itemIdSet = useMemo(() => new Set(items.map(item => item.id)), [items]);
  const invalidCount = useMemo(
    () =>
      parsedRelations.relations.filter(
        relation => !itemIdSet.has(relation.fromId) || !itemIdSet.has(relation.toId),
      ).length,
    [parsedRelations, itemIdSet],
  );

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
        await renameItemCascade(db, {
          id: target.itemId,
          bookId: bookId ?? '',
          oldTitle: target.title,
          newTitle: title,
        });
      }
      // Custom document categories also track their card title as the name.
      if (target.key === null) {
        await updateCategory(db, target.categoryId, { name: title });
      }
      setDocRenaming(null);
      await load();
    },
    [docRenaming, bookId, load],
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

  const handleRelationChange = useCallback(
    (text: string) => {
      setRelationText(text);
      scheduleRelationSave(activeCategoryId, text);
    },
    [activeCategoryId, scheduleRelationSave],
  );

  const handleGraphLayoutChange = useCallback(
    (layout: Record<string, Pt>) => {
      setGraphLayout(layout);
      scheduleLayoutSave(activeCategoryId, layout);
    },
    [activeCategoryId, scheduleLayoutSave],
  );

  const handleRelayout = useCallback(() => {
    if (layoutTimerRef.current) {
      clearTimeout(layoutTimerRef.current);
      layoutTimerRef.current = null;
    }
    pendingLayoutRef.current = null;
    setGraphLayout({});
    setRelayoutNonce(current => current + 1);
    getDb()
      .then(db => saveGraphLayout(db, activeCategoryId, {}))
      .catch(error => console.log('[Moxia] reset graph layout failed', error));
  }, [activeCategoryId]);

  const handleCleanInvalid = useCallback(() => {
    const parsed = parseRelations(relationText);
    const cleaned = parsed.lines.filter(
      line =>
        line.kind !== 'relation' ||
        (itemIdSet.has(line.relation.fromId) && itemIdSet.has(line.relation.toId)),
    );
    handleRelationChange(normalizeRelationText(serializeRelations(cleaned)));
  }, [relationText, itemIdSet, handleRelationChange]);

  const handleCreateRelation = useCallback(
    (fromId: string, toId: string, dir: RelDir) => {
      const fromTitle = itemNameById.get(fromId);
      const toTitle = itemNameById.get(toId);
      if (!fromTitle || !toTitle) {
        return;
      }
      const result = addRelationText(
        relationText,
        { id: fromId, title: fromTitle },
        { id: toId, title: toTitle },
        dir,
      );
      if (!result.ok) {
        if (result.reason) {
          toast.info(result.reason);
        }
        return;
      }
      handleRelationChange(result.text);
    },
    [relationText, itemNameById, handleRelationChange, toast],
  );

  const handleDeleteRelation = useCallback(
    (relation: Relation) => {
      handleRelationChange(
        removeRelationText(
          relationText,
          { id: relation.fromId, title: relation.from },
          { id: relation.toId, title: relation.to },
          relation.dir,
        ),
      );
    },
    [relationText, handleRelationChange],
  );

  const handleUpdateDesc = useCallback(
    (relation: Relation, desc: string) => {
      handleRelationChange(
        setRelationDescText(
          relationText,
          { id: relation.fromId, title: relation.from },
          { id: relation.toId, title: relation.to },
          relation.dir,
          desc,
        ),
      );
    },
    [relationText, handleRelationChange],
  );

  const handleNodePress = useCallback(
    (id: string) => {
      const item = items.find(candidate => candidate.id === id);
      if (!item) {
        return;
      }
      setNodePopover({ id: item.id, name: item.title, content: item.content_md });
    },
    [items],
  );

  const handleOpenNodeItem = useCallback(() => {
    const current = nodePopover;
    setNodePopover(null);
    if (!current) {
      return;
    }
    Promise.all([flushRelations(), flushLayout()])
      .catch(error => console.log('[Moxia] flush before open node failed', error))
      .finally(() => {
        navigation.push('ItemPreview', { itemId: current.id, categoryId: activeCategoryId });
      });
  }, [nodePopover, navigation, activeCategoryId, flushRelations, flushLayout]);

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

  const showRelationToggle = (category?.enable_relation ?? 0) === 1;
  const searchActive = !isDocsTab && searchOpen;

  const moreItems: PopoverItem[] = useMemo(
    () =>
      moreHidden.map(tab =>
        tab.id === ADD_TAB_ID
          ? {
              key: 'add',
              label: '添加分类',
              icon: <Text style={styles.moreAddGlyph}>＋</Text>,
              onPress: () => navigation.navigate('CategoryEdit', {}),
            }
          : {
              key: tab.id,
              label: tab.name,
              icon: <CategoryIcon name={tab.icon} size={16} color={colors.text} />,
              active: tab.id === activeCategoryId,
              onPress: () => switchCategory(tab.id),
            },
      ),
    [moreHidden, activeCategoryId, switchCategory, navigation],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        {searchActive ? (
          <View style={styles.searchRow}>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索本分类标题或正文"
              autoFocus
              style={styles.searchInput}
            />
            <Pressable
              onPress={() => {
                setQuery('');
                setSearchOpen(false);
              }}
              hitSlop={10}>
              <CloseIcon color={colors.textMuted} />
            </Pressable>
          </View>
        ) : (
          <>
            <CategoryTabs
              categories={tabRows}
              activeId={activeCategoryId}
              onChange={switchCategory}
              onAdd={() => navigation.navigate('CategoryEdit', {})}
              onOpenMore={(anchor, hidden) => {
                setMoreHidden(hidden);
                setMoreAnchor(anchor);
              }}
            />
            <View style={styles.actionRow}>
              <View style={styles.actionsLeft}>
                {showRelationToggle ? (
                  <Pressable
                    onPress={() => setView(current => (current === 'cards' ? 'relations' : 'cards'))}
                    hitSlop={10}>
                    {view === 'cards' ? (
                      <RelationIcon color={colors.textMuted} size={22} />
                    ) : (
                      <CardsIcon color={colors.accent} size={22} />
                    )}
                  </Pressable>
                ) : null}
                {!isDocsTab && view === 'cards' ? (
                  <Pressable onPress={() => setSearchOpen(true)} hitSlop={10}>
                    <SearchIcon color={colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.actionsRight}>
                {isDocsTab ? null : (
                  <Pressable
                    onPress={() =>
                      activeCategoryId &&
                      navigation.navigate('CategoryEdit', { categoryId: activeCategoryId })
                    }
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="编辑分类">
                    <SettingsIcon color={colors.textMuted} size={22} />
                  </Pressable>
                )}
                <Pressable
                  ref={addRef}
                  onPress={handleAddPress}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={isDocsTab ? '新建文档' : '新建卡片'}
                  style={styles.addButton}>
                  <Text style={styles.addButtonText}>＋</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </View>

      {isDocsTab ? (
        visibleDocs.length === 0 ? (
          <EmptyState title="还没有文档" body="点击右上角 ＋ 新建一篇文档。" />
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
        <>
          {view === 'relations' ? (
            <View style={styles.relationArea}>
              <RelationGraph
                nodes={graphNodes}
                relations={parsedRelations.relations}
                config={relationConfig}
                persisted={graphLayout}
                layoutKind={graphLayoutKind}
                resetNonce={relayoutNonce}
                invalidCount={invalidCount}
                onOpenItem={handleNodePress}
                onCreateRelation={handleCreateRelation}
                onDeleteRelation={handleDeleteRelation}
                onUpdateDesc={handleUpdateDesc}
                onLayoutChange={handleGraphLayoutChange}
                onRelayout={handleRelayout}
                onCleanInvalid={handleCleanInvalid}
                locked={graphLocked}
                onToggleLock={() => setGraphLocked(current => !current)}
              />
            </View>
          ) : visible.length === 0 ? (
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
          )}
        </>
      )}

      <RefPopover
        visible={nodePopover !== null}
        name={nodePopover?.name ?? ''}
        content={nodePopover?.content ?? ''}
        onOpenItem={handleOpenNodeItem}
        onClose={() => setNodePopover(null)}
      />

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

      <Popover
        visible={moreAnchor !== null}
        items={moreItems}
        onClose={() => setMoreAnchor(null)}
        top={moreAnchor ? moreAnchor.y + moreAnchor.h + 6 : 0}
        right={
          moreAnchor
            ? Math.max(spacing.lg, width - (moreAnchor.x + moreAnchor.w))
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
  relationArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  actionsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  actionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  moreAddGlyph: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  searchInput: {
    flex: 1,
  },
  addButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  addButtonText: {
    color: colors.onAccent,
    fontSize: fontSize.lg,
    fontWeight: '800',
    lineHeight: 20,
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
