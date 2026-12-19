import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BottomSheet } from './BottomSheet';
import { SearchInput } from './SearchInput';
import { getDb } from '../db/db';
import { listCategories } from '../db/repos/categories';
import { searchByBook } from '../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../db/types';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type SelectedItem = {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
};

type Props = {
  visible: boolean;
  bookId: string;
  excludeItemId?: string;
  selectedId?: string;
  onSelect: (item: SelectedItem) => void;
  onClose: () => void;
};

/** Searchable card picker scoped to one book; cross-category by design. */
export function ItemSelector({
  visible,
  bookId,
  excludeItemId,
  selectedId,
  onSelect,
  onClose,
}: Props) {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [query, setQuery] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setQuery('');
    setFilterCategoryId(null);
    let cancelled = false;
    setLoading(true);
    getDb()
      .then(async db => {
        const cats = await listCategories(db, bookId);
        const rows = await searchByBook(db, bookId, '');
        if (!cancelled) {
          setCategories(cats);
          setItems(rows);
        }
      })
      .catch(error => console.log('[Moxia] load selector items failed', error))
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visible, bookId]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    const term = query.trim();
    if (!term) {
      getDb()
        .then(db => searchByBook(db, bookId, ''))
        .then(setItems)
        .catch(error => console.log('[Moxia] reset selector search failed', error));
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      getDb()
        .then(db => searchByBook(db, bookId, term))
        .then(rows => {
          if (!cancelled) {
            setItems(rows);
          }
        })
        .catch(error => console.log('[Moxia] selector search failed', error));
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [visible, bookId, query]);

  const categoryNameById = useMemo(
    () => new Map(categories.map(cat => [cat.id, cat.name])),
    [categories],
  );
  const filterCategories = useMemo(() => {
    const ids = new Set(items.map(item => item.category_id));
    return categories.filter(cat => cat.key !== null || ids.has(cat.id));
  }, [categories, items]);
  const visibleItems = useMemo(
    () =>
      items.filter(
        item =>
          item.id !== excludeItemId &&
          (filterCategoryId === null || item.category_id === filterCategoryId),
      ),
    [items, excludeItemId, filterCategoryId],
  );

  return (
    <BottomSheet visible={visible} onClose={onClose} handle keyboardAvoiding style={styles.sheet}>
      <View style={styles.header}>
        <Text style={styles.title}>选择卡片</Text>
        <Pressable onPress={onClose} hitSlop={10}>
          <Text style={styles.close}>关闭</Text>
        </Pressable>
      </View>
      <SearchInput
        value={query}
        onChangeText={setQuery}
        placeholder="按标题搜索当前作品中的卡片"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filters}>
        <Pressable
          onPress={() => setFilterCategoryId(null)}
          style={[styles.filterChip, filterCategoryId === null && styles.filterChipActive]}>
          <Text
            style={[styles.filterText, filterCategoryId === null && styles.filterTextActive]}>
            全部
          </Text>
        </Pressable>
        {filterCategories.map(cat => {
          const active = filterCategoryId === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => setFilterCategoryId(active ? null : cat.id)}
              style={[styles.filterChip, active && styles.filterChipActive]}>
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {cat.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {visibleItems.length === 0 ? (
            <Text style={styles.empty}>没有可选择的卡片</Text>
          ) : (
            visibleItems.map(item => {
              const active = item.id === selectedId;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    onSelect({
                      id: item.id,
                      title: item.title,
                      categoryId: item.category_id,
                      categoryName: categoryNameById.get(item.category_id) ?? '',
                    });
                    onClose();
                  }}
                  style={[styles.row, active && styles.rowActive]}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.rowCategory} numberOfLines={1}>
                    {categoryNameById.get(item.category_id) ?? ''}
                  </Text>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    maxHeight: '82%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  close: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  filters: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  filterChipActive: {
    backgroundColor: 'rgba(56,189,248,0.18)',
  },
  filterText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  filterTextActive: {
    color: colors.accent,
  },
  center: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  list: {
    maxHeight: 340,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    paddingVertical: spacing.lg,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  rowActive: {
    borderWidth: 1,
    borderColor: colors.accent,
  },
  rowTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  rowCategory: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
});
