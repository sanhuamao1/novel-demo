import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { PromptDialog } from '../../components/PromptDialog';
import { EditIcon } from '../../components/EditorModeIcon';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { useToast } from '../../components/Toast';
import { DocumentPreview } from '../lore/DocumentPreview';
import { getDb } from '../../db/db';
import { listCategories } from '../../db/repos/categories';
import {
  createItem,
  deleteItemCascade,
  duplicateItem,
  listByCategory,
  renameItemCascade,
} from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import { NarrativeIcon, OutlineIcon } from '../../nav/TabIcons';
import type { OutlineStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<OutlineStackParamList, 'OutlineHome'>;

/** Top-level split of the 规划 tab: classic outline vs. narrative lines. */
type Zone = 'outline' | 'narrative';

/**
 * 规划 tab: a left icon toggles between 大纲 (`placement='outline'`) and
 * 叙事线 (`placement='narrative'`). Next to it, one row of pills lists the
 * active zone's categories (总纲 / 篇纲 / 章纲 / 事件 …), each showing that
 * category's card list.
 */
export function OutlineHomeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();
  const toast = useToast();

  const [zone, setZone] = useState<Zone>('outline');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [tick, setTick] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const activeCategory = useMemo(
    () => categories.find(c => c.id === activeCategoryId) ?? null,
    [categories, activeCategoryId],
  );

  const loadCategories = useCallback(async (): Promise<CategoryRow[]> => {
    if (!bookId) {
      return [];
    }
    const db = await getDb();
    const all = await listCategories(db, bookId);
    const scoped = all.filter(c => c.placement === zone);
    setCategories(scoped);
    setActiveCategoryId(current =>
      current && scoped.some(c => c.id === current) ? current : scoped[0]?.id ?? null,
    );
    return scoped;
  }, [bookId, zone]);

  useFocusEffect(
    useCallback(() => {
      loadCategories().catch(error =>
        console.log('[Moxia] load outline categories failed', error),
      );
    }, [loadCategories]),
  );

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!bookId || !activeCategoryId) {
        if (!cancelled) {
          setItems([]);
        }
        return;
      }
      const db = await getDb();
      const rows = await listByCategory(db, activeCategoryId);
      if (!cancelled) {
        setItems(rows);
      }
    };
    run().catch(error => console.log('[Moxia] load outline items failed', error));
    return () => {
      cancelled = true;
    };
  }, [bookId, activeCategoryId, tick]);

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

  const switchCategory = useCallback(
    (id: string) => {
      if (id === activeCategoryId) {
        return;
      }
      setActiveCategoryId(id);
      setQuery('');
      setSearchOpen(false);
    },
    [activeCategoryId],
  );

  const toggleZone = useCallback(() => {
    setZone(current => (current === 'outline' ? 'narrative' : 'outline'));
    // Clear immediately so the old zone's pills/list never flash under the new
    // icon; `loadCategories` repopulates once the DB query resolves.
    setCategories([]);
    setActiveCategoryId(null);
    setItems([]);
    setQuery('');
    setSearchOpen(false);
  }, []);

  const handleAdd = useCallback(async () => {
    if (!bookId || !activeCategoryId) {
      return;
    }
    const db = await getDb();
    const item = await createItem(db, { bookId, categoryId: activeCategoryId, content: '' });
    navigation.navigate('ItemEdit', {
      itemId: item.id,
      categoryId: activeCategoryId,
      isNew: true,
    });
  }, [bookId, activeCategoryId, navigation]);

  const handleDuplicate = useCallback(
    async (item: LoreItemRow) => {
      const db = await getDb();
      await duplicateItem(db, item.id);
      await loadCategories();
      setTick(current => current + 1);
    },
    [loadCategories],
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
      setTick(current => current + 1);
      if (result.refCount > 0 || result.relationCount > 0) {
        toast.success(
          `引用 ${result.refCount} 处，关系 ${result.relationCount} 处已同步新名称。`,
        );
      }
    },
    [renaming, toast],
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
    await loadCategories();
    setTick(current => current + 1);
    if (result.affected > 0) {
      toast.success(`已删除，${result.affected} 处引用已转为纯文本名称。`);
    }
  }, [deleting, loadCategories, toast]);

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
          navigation.navigate('ItemPreview', {
            itemId: item.id,
            categoryId: activeCategoryId ?? undefined,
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

  const isDocument = activeCategory?.view === 'document';

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.actionsRow}>
        {searchOpen ? (
          <>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索本分类标题或正文"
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
            <Pressable
              onPress={toggleZone}
              hitSlop={8}
              style={({ pressed }) => [styles.zoneToggle, pressed && styles.zoneTogglePressed]}
              accessibilityRole="button"
              accessibilityLabel={zone === 'outline' ? '切换到叙事线' : '切换到大纲'}>
              <OutlineIcon
                color={zone === 'outline' ? colors.accent : colors.textMuted}
                size={20}
                focused={zone === 'outline'}
              />
              <NarrativeIcon
                color={zone === 'narrative' ? colors.accent : colors.textMuted}
                size={20}
                focused={zone === 'narrative'}
              />
            </Pressable>
            {categories.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.tabScroll}
                contentContainerStyle={styles.tabRow}>
                {categories.map(category => {
                  const active = category.id === activeCategoryId;
                  return (
                    <Pressable
                      key={category.id}
                      onPress={() => switchCategory(category.id)}
                      style={[styles.tabPill, active && styles.tabPillActive]}>
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>
                        {category.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
            <View style={styles.actionsRight}>
              {isDocument ? (
                <Pressable
                  onPress={() =>
                    activeCategoryId &&
                    navigation.navigate('ItemEdit', { categoryId: activeCategoryId })
                  }
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="编辑内容"
                  style={styles.iconButton}>
                  <EditIcon color={colors.text} size={20} />
                </Pressable>
              ) : (
                <>
                  <Pressable onPress={() => setSearchOpen(true)} hitSlop={10}>
                    <SearchIcon color={colors.textMuted} />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      handleAdd().catch(error =>
                        console.log('[Moxia] add outline item failed', error),
                      );
                    }}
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

      {categories.length === 0 ? (
        <EmptyState
          title={zone === 'outline' ? '还没有大纲' : '还没有叙事线'}
          body={
            zone === 'outline'
              ? '这本书没有大纲分类，可在设定页新建分类并设为大纲。'
              : '这本书没有叙事线分类。'
          }
        />
      ) : isDocument ? (
        <DocumentPreview key={activeCategoryId} categoryId={activeCategoryId ?? ''} />
      ) : visible.length === 0 ? (
        <EmptyState
          title={
            items.length === 0 ? `还没有${activeCategory?.name ?? '大纲'}卡片` : '没有匹配的卡片'
          }
          body={items.length === 0 ? '点击右侧 ＋ 新建一张卡片。' : '换个关键词试试。'}
        />
      ) : (
        <FlatList
          data={visible}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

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
  zoneToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  zoneTogglePressed: {
    opacity: 0.7,
  },
  headerSearch: {
    flex: 1,
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabScroll: {
    flexShrink: 1,
    flexGrow: 0,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  tabPillActive: {
    backgroundColor: colors.accent,
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  tabTextActive: {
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
