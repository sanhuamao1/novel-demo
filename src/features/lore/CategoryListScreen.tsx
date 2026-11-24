import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { PromptDialog } from '../../components/PromptDialog';
import { SearchIcon } from '../../components/SearchIcon';
import { SearchInput } from '../../components/SearchInput';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import {
  createItem,
  deleteItem,
  duplicateItem,
  listByCategory,
  renameItem,
} from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { previewText } from '../../lib/plaintext';
import type { LoreStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'CategoryList'>;
type Route = RouteProp<LoreStackParamList, 'CategoryList'>;

type ViewMode = 'cards' | 'relations';

export function CategoryListScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();
  const { categoryId } = route.params;

  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [view, setView] = useState<ViewMode>('cards');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [menuItem, setMenuItem] = useState<LoreItemRow | null>(null);
  const [renaming, setRenaming] = useState<LoreItemRow | null>(null);
  const [deleting, setDeleting] = useState<LoreItemRow | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const [cat, rows] = await Promise.all([
      getCategory(db, categoryId),
      listByCategory(db, categoryId),
    ]);
    setCategory(cat);
    setItems(rows);
  }, [categoryId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => console.log('[Moxia] load category failed', error));
    }, [load]),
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
    const item = await createItem(db, { bookId, categoryId });
    navigation.navigate('ItemEdit', { itemId: item.id, categoryId });
  }, [bookId, categoryId, navigation]);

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
      await renameItem(db, renaming.id, title);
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
    await deleteItem(db, deleting.id);
    setDeleting(null);
    await load();
  }, [deleting, load]);

  const addItems: ActionSheetItem[] = [
    { label: '新建卡片', onPress: handleAdd },
    {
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
        onPress={() => navigation.navigate('ItemEdit', { itemId: item.id, categoryId })}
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

  const showRelationToggle = (category?.enable_relation ?? 0) === 1;

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        {searchOpen ? (
          <SearchInput
            value={query}
            onChangeText={setQuery}
            placeholder="搜索本分类标题或正文"
            autoFocus
            style={styles.headerSearch}
          />
        ) : (
          <Text style={styles.title} numberOfLines={1}>
            {category?.name ?? '分类'}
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
          <Pressable onPress={() => setAddOpen(true)} hitSlop={10} style={styles.addButton}>
            <Text style={styles.addButtonText}>＋</Text>
          </Pressable>
        </View>
      </View>

      {showRelationToggle ? (
        <View style={styles.toggleRow}>
          <Pressable
            onPress={() => setView('cards')}
            style={[styles.togglePill, view === 'cards' && styles.togglePillActive]}>
            <Text style={[styles.toggleText, view === 'cards' && styles.toggleTextActive]}>
              卡片
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setView('relations')}
            style={[styles.togglePill, view === 'relations' && styles.togglePillActive]}>
            <Text style={[styles.toggleText, view === 'relations' && styles.toggleTextActive]}>
              关系
            </Text>
          </Pressable>
        </View>
      ) : null}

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
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={addOpen}
        title="添加"
        items={addItems}
        onClose={() => setAddOpen(false)}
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
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerSearch: {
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
  toggleRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  togglePill: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  togglePillActive: {
    backgroundColor: colors.accent,
  },
  toggleText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: colors.onAccent,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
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
