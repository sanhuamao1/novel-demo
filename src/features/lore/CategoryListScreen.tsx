import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { CategorySwitcher } from '../../components/CategorySwitcher';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { Popover, type PopoverItem } from '../../components/Popover';
import { PromptDialog } from '../../components/PromptDialog';
import { PreviewIcon, SourceIcon } from '../../components/EditorModeIcon';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { CardsIcon, RelationIcon } from '../../components/ViewModeIcon';
import { getDb } from '../../db/db';
import {
  countCardsByCategory,
  getCategory,
  listLoreCategories,
} from '../../db/repos/categories';
import {
  createItem,
  deleteItemCascade,
  duplicateItem,
  listByCategory,
  prefillTemplateForCategory,
  renameItemCascade,
} from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import type { LoreStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { DocumentEditor } from './DocumentEditor';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'CategoryList'>;
type Route = RouteProp<LoreStackParamList, 'CategoryList'>;

type ViewMode = 'cards' | 'relations';
type EditMode = 'source' | 'preview';
type Anchor = { x: number; y: number; w: number; h: number };

export function CategoryListScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();
  const addRef = useRef<ComponentRef<typeof Pressable>>(null);

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState(route.params.categoryId);
  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('cards');
  const [docMode, setDocMode] = useState<EditMode>('preview');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const [addAnchor, setAddAnchor] = useState<Anchor | null>(null);
  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const cats = bookId ? await listLoreCategories(db, bookId) : [];
    const cat = cats.find(c => c.id === activeCategoryId) ?? (await getCategory(db, activeCategoryId));
    setCategories(cats);
    setCategory(cat);
    if (bookId) {
      setCounts(await countCardsByCategory(db, bookId));
    }
    if (cat && cat.view === 'card') {
      setItems(await listByCategory(db, activeCategoryId));
    } else {
      setItems([]);
    }
    if (cat && cat.enable_relation !== 1) {
      setView('cards');
    }
  }, [bookId, activeCategoryId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load category failed', error));
    }, [load]),
  );

  const switchCategory = useCallback(
    (id: string) => {
      if (id === activeCategoryId) {
        return;
      }
      setActiveCategoryId(id);
      setView('cards');
      setQuery('');
      setSearchOpen(false);
    },
    [activeCategoryId],
  );

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return items;
    }
    return items.filter(
      item =>
        item.title.toLowerCase().includes(term) ||
        item.content_md.toLowerCase().includes(term),
    );
  }, [items, query]);

  const handleAdd = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const skeleton = await prefillTemplateForCategory(db, activeCategoryId);
    const item = await createItem(db, { bookId, categoryId: activeCategoryId, content: skeleton });
    navigation.navigate('ItemEdit', { itemId: item.id, categoryId: activeCategoryId, isNew: true });
  }, [bookId, activeCategoryId, navigation]);

  const handleDuplicate = useCallback(
    async (item: LoreItemRow) => {
      const db = await getDb();
      await duplicateItem(db, item.id);
      await load();
    },
    [load],
  );

  const handleRename = useCallback(
    async (title: string) => {
      if (!renaming) {
        return;
      }
      const db = await getDb();
      const result = await renameItemCascade(db, {
        id: renaming.id,
        bookId: renaming.book_id,
        oldTitle: renaming.title,
        newTitle: title,
      });
      setRenaming(null);
      await load();
      if (result.refCount > 0 || result.relationCount > 0) {
        Alert.alert(
          '已更新关联',
          `引用 ${result.refCount} 处，关系 ${result.relationCount} 处已同步新名称。`,
        );
      }
    },
    [renaming, load],
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    const result = await deleteItemCascade(db, {
      id: deleting.id,
      bookId: deleting.book_id,
    });
    setDeleting(null);
    await load();
    if (result.affected > 0) {
      Alert.alert('已删除', `${result.affected} 处引用已转为纯文本名称。`);
    }
  }, [deleting, load]);

  const openAddPopover = useCallback(() => {
    addRef.current?.measureInWindow((x, y, w, h) => setAddAnchor({ x, y, w, h }));
  }, []);

  const addItems: PopoverItem[] = [
    {
      key: 'new',
      label: '新建卡片',
      onPress: () => {
        handleAdd().catch(error => console.log('[Moxia] add item failed', error));
      },
    },
    {
      key: 'ai',
      label: 'AI 生成（即将开放）',
      onPress: () => Alert.alert('即将开放', 'AI 生成卡片将在后续版本提供。'),
    },
  ];

  const menuItems: ActionSheetItem[] = menuItem
    ? [
        { label: '重命名', onPress: () => setRenaming(menuItem) },
        { label: '复制', onPress: () => handleDuplicate(menuItem) },
        { label: '删除', onPress: () => setDeleting(menuItem), destructive: true },
      ]
    : [];

  const renderItem = ({ item }: { item: LoreItemRow }) => {
    const preview = previewText(item.content_md);
    return (
      <Pressable
        onPress={() =>
          navigation.navigate('ItemEdit', { itemId: item.id, categoryId: activeCategoryId })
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

  const isDocument = category?.view === 'document';
  const showRelationToggle = (category?.enable_relation ?? 0) === 1;
  const searchActive = !isDocument && searchOpen;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        {searchActive ? (
          <>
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
          </>
        ) : (
          <>
            <View style={styles.switcherWrap}>
              <CategorySwitcher
                categories={categories}
                activeId={activeCategoryId}
                counts={counts}
                open={switcherOpen}
                onOpen={() => setSwitcherOpen(true)}
                onClose={() => setSwitcherOpen(false)}
                onChange={switchCategory}
              />
            </View>
            <View style={styles.headerActions}>
              {isDocument ? (
                <Pressable
                  onPress={() =>
                    setDocMode(current => (current === 'source' ? 'preview' : 'source'))
                  }
                  hitSlop={8}
                  style={styles.modeButton}>
                  {docMode === 'source' ? (
                    <PreviewIcon color={colors.text} size={15} />
                  ) : (
                    <SourceIcon color={colors.text} size={15} />
                  )}
                  <Text style={styles.modeText}>{docMode === 'source' ? '预览' : '源码'}</Text>
                </Pressable>
              ) : (
                <>
                  {showRelationToggle ? (
                    <Pressable
                      onPress={() =>
                        setView(current => (current === 'cards' ? 'relations' : 'cards'))
                      }
                      hitSlop={10}>
                      {view === 'cards' ? (
                        <RelationIcon color={colors.textMuted} size={22} />
                      ) : (
                        <CardsIcon color={colors.accent} size={22} />
                      )}
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => setSearchOpen(true)} hitSlop={10}>
                    <SearchIcon color={colors.textMuted} />
                  </Pressable>
                  <Pressable
                    ref={addRef}
                    onPress={openAddPopover}
                    hitSlop={10}
                    style={styles.addButton}>
                    <Text style={styles.addButtonText}>＋</Text>
                  </Pressable>
                </>
              )}
            </View>
          </>
        )}
      </View>

      {isDocument ? (
        <DocumentEditor key={activeCategoryId} categoryId={activeCategoryId} mode={docMode} />
      ) : (
        <>
          {view === 'relations' ? (
            <EmptyState title="关系视图" body="关系行编辑器与关系图将在 M4 接入。" />
          ) : visible.length === 0 ? (
            <EmptyState
              title={items.length === 0 ? '还没有卡片' : '没有匹配的卡片'}
              body={items.length === 0 ? '点击右上角 ＋ 新建一张卡片。' : '换个关键词试试。'}
              primaryLabel={items.length === 0 ? '新建卡片' : undefined}
              onPrimary={items.length === 0 ? handleAdd : undefined}
            />
          ) : (
            <FlatList
              data={visible}
              keyExtractor={item => item.id}
              renderItem={renderItem}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: insets.bottom + spacing.xl },
              ]}
              showsVerticalScrollIndicator={false}
            />
          )}
        </>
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
        title={menuItem?.title}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  switcherWrap: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  modeText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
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
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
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
