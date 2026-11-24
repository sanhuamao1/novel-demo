import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { CategoryIcon } from '../../components/CategoryIcon';
import { getDb } from '../../db/db';
import { getBook } from '../../db/repos/books';
import {
  countCardsByCategory,
  deleteCategory,
  listLoreCategories,
} from '../../db/repos/categories';
import type { CategoryRow } from '../../db/types';
import { iconFor } from '../../lib/categoryIcon';
import type { LoreStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'LoreHome'>;

const COLUMNS = 4;

export function LoreHomeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();

  const [bookTitle, setBookTitle] = useState('');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [menuCategory, setMenuCategory] = useState<CategoryRow | null>(null);
  const [deleting, setDeleting] = useState<CategoryRow | null>(null);

  const load = useCallback(async () => {
    if (!bookId) {
      setLoading(false);
      return;
    }
    const db = await getDb();
    const [book, rows, cardCounts] = await Promise.all([
      getBook(db, bookId),
      listLoreCategories(db, bookId),
      countCardsByCategory(db, bookId),
    ]);
    setBookTitle(book?.title ?? '');
    setCategories(rows);
    setCounts(cardCounts);
    setLoading(false);
  }, [bookId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => {
        console.log('[Moxia] load lore failed', error);
        setLoading(false);
      });
    }, [load]),
  );

  const tileSize = (width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS;

  const openCategory = useCallback(
    (category: CategoryRow) => {
      if (category.view === 'document') {
        navigation.navigate('ItemEdit', { categoryId: category.id });
      } else {
        navigation.navigate('CategoryList', { categoryId: category.id });
      }
    },
    [navigation],
  );

  const handleDelete = useCallback(async () => {
    if (!deleting) {
      return;
    }
    const db = await getDb();
    await deleteCategory(db, deleting.id);
    setDeleting(null);
    await load();
  }, [deleting, load]);

  const menuItems: ActionSheetItem[] = menuCategory
    ? [
        {
          label: '编辑分类',
          onPress: () => navigation.navigate('CategoryEdit', { categoryId: menuCategory.id }),
        },
        ...(menuCategory.is_preset === 1
          ? []
          : [
              {
                label: '删除分类',
                destructive: true,
                onPress: () => setDeleting(menuCategory),
              } as ActionSheetItem,
            ]),
      ]
    : [];

  const renderTile = (category: CategoryRow) => {
    const count = counts[category.id] ?? 0;
    const label =
      category.builtin_key === 'work' && bookTitle ? bookTitle : category.name;
    const showCount = category.view === 'card' && count > 0;
    return (
      <Pressable
        key={category.id}
        onPress={() => openCategory(category)}
        onLongPress={() => setMenuCategory(category)}
        delayLongPress={350}
        style={({ pressed }) => [
          styles.tile,
          { width: tileSize, height: tileSize },
          pressed && styles.tilePressed,
        ]}>
        <CategoryIcon name={iconFor(category)} size={26} color={colors.accent} />
        <View style={styles.tileMeta}>
          <Text style={styles.tileName} numberOfLines={1}>
            {label}
          </Text>
          {showCount ? <Text style={styles.tileCount}>{count}</Text> : null}
        </View>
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

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {bookTitle || '设定'}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.gridWrap, { paddingBottom: insets.bottom + spacing.xl }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.grid}>
          {categories.map(renderTile)}
          <Pressable
            onPress={() => navigation.navigate('CategoryEdit', {})}
            style={({ pressed }) => [
              styles.tile,
              styles.addTile,
              { width: tileSize, height: tileSize },
              pressed && styles.tilePressed,
            ]}>
            <Text style={styles.addGlyph}>＋</Text>
            <Text style={styles.addLabel}>新建分类</Text>
          </Pressable>
        </View>
      </ScrollView>

      <ActionSheet
        visible={menuCategory !== null}
        title={menuCategory?.name}
        items={menuItems}
        onClose={() => setMenuCategory(null)}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除「${deleting?.name ?? ''}」？`}
        message="该自定义分类下的卡片与关系文本将被一并删除，无法恢复。"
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
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
  },
  gridWrap: {
    paddingHorizontal: spacing.lg,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  tile: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  tilePressed: {
    opacity: 0.8,
  },
  tileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    maxWidth: '100%',
  },
  tileName: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
    flexShrink: 1,
  },
  tileCount: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  addTile: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    backgroundColor: 'transparent',
  },
  addGlyph: {
    color: colors.accent,
    fontSize: 24,
    fontWeight: '800',
  },
  addLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
});
