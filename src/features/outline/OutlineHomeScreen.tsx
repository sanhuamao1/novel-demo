import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BookTitle } from '../../components/BookTitle';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { PromptDialog } from '../../components/PromptDialog';
import { CloseIcon, SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { getDb } from '../../db/db';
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
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import type { OutlineStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<OutlineStackParamList, 'OutlineHome'>;

export function OutlineHomeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const loadCategories = useCallback(async (): Promise<CategoryRow[]> => {
    if (!bookId) {
      return [];
    }
    const db = await getDb();
    const all = await listCategories(db, bookId);
    const outline = all.filter(
      c => c.placement === 'outline' || c.placement === 'event',
    );
    setCategories(outline);
    setCounts(await countCardsByCategory(db, bookId));
    return outline;
  }, [bookId]);

  const loadItems = useCallback(async (categoryId: string | null) => {
    if (!categoryId) {
      setItems([]);
      return;
    }
    const db = await getDb();
    setItems(await listByCategory(db, categoryId));
  }, []);

  const load = useCallback(async () => {
    if (!bookId) {
      setCategories([]);
      setLoading(false);
      return;
    }
    const outline = await loadCategories();
    setActiveCategoryId(current => {
      const next =
        current && outline.some(c => c.id === current) ? current : outline[0]?.id ?? null;
      return next;
    });
  }, [bookId, loadCategories]);

  // Reload categories (and book title) whenever the screen gains focus.
  useFocusEffect(
    useCallback(() => {
      load()
        .catch(error => console.log('[Moxia] load outline failed', error))
        .finally(() => setLoading(false));
    }, [load]),
  );

  // Reload the active category's cards when category / book / query changes.
  useFocusEffect(
    useCallback(() => {
      loadItems(activeCategoryId).catch(error =>
        console.log('[Moxia] load outline items failed', error),
      );
    }, [loadItems, activeCategoryId]),
  );

  const activeCategory = useMemo(
    () => categories.find(c => c.id === activeCategoryId) ?? null,
    [categories, activeCategoryId],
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

  const switchCategory = useCallback((id: string) => {
    setActiveCategoryId(current => (current === id ? current : id));
    setQuery('');
    setSearchOpen(false);
  }, []);

  const handleAdd = useCallback(async () => {
    if (!bookId || !activeCategoryId) {
      return;
    }
    const db = await getDb();
    const skeleton = await prefillTemplateForCategory(db, activeCategoryId);
    const item = await createItem(db, {
      bookId,
      categoryId: activeCategoryId,
      content: skeleton,
    });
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
      await loadItems(activeCategoryId);
      await loadCategories();
    },
    [activeCategoryId, loadCategories, loadItems],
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
      await loadItems(activeCategoryId);
      if (result.refCount > 0 || result.relationCount > 0) {
        Alert.alert(
          '已更新关联',
          `引用 ${result.refCount} 处，关系 ${result.relationCount} 处已同步新名称。`,
        );
      }
    },
    [renaming, activeCategoryId, loadItems],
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
    await loadItems(activeCategoryId);
    await loadCategories();
    if (result.affected > 0) {
      Alert.alert('已删除', `${result.affected} 处引用已转为纯文本名称。`);
    }
  }, [deleting, activeCategoryId, loadCategories, loadItems]);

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
          navigation.navigate('ItemEdit', { itemId: item.id, categoryId: activeCategoryId ?? undefined })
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

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!bookId) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
        <EmptyState title="没有打开的作品" body="请先从书架选择或新建一本书。" />
      </View>
    );
  }

  if (categories.length === 0) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
        <EmptyState
          title="还没有大纲或事件"
          body="这本书没有大纲/事件分类，可在设定页新建分类并设为大纲或事件。"
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        {searchOpen ? (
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
            <View style={styles.titleWrap}>
              <BookTitle />
            </View>
            {activeCategory ? (
              <View style={styles.headerActions}>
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
              </View>
            ) : null}
          </>
        )}
      </View>

      {!searchOpen ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.pillScroll}
          contentContainerStyle={styles.pillRow}>
          {categories.map(category => {
            const active = category.id === activeCategoryId;
            const count = counts[category.id] ?? 0;
            return (
              <Pressable
                key={category.id}
                onPress={() => switchCategory(category.id)}
                style={({ pressed }) => [
                  styles.pill,
                  active && styles.pillActive,
                  pressed && styles.pillPressed,
                ]}>
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {category.name}
                </Text>
                {count > 0 ? (
                  <Text style={[styles.pillCount, active && styles.pillCountActive]}>
                    {count}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? '还没有卡片' : '没有匹配的卡片'}
          body={items.length === 0 ? '点击右上角 ＋ 新建一张卡片。' : '换个关键词试试。'}
          primaryLabel={items.length === 0 ? '新建卡片' : undefined}
          onPrimary={
            items.length === 0
              ? () =>
                  handleAdd().catch(error =>
                    console.log('[Moxia] add outline item failed', error),
                  )
              : undefined
          }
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
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  titleWrap: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  searchInput: {
    flex: 1,
  },
  pillScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  pillRow: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  pillActive: {
    backgroundColor: colors.accent,
  },
  pillPressed: {
    opacity: 0.8,
  },
  pillText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  pillTextActive: {
    color: colors.onAccent,
  },
  pillCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  pillCountActive: {
    color: colors.onAccent,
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
