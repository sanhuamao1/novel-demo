import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDb } from '../db/db';
import { listLoreCategories } from '../db/repos/categories';
import { listByCategory, searchByBook } from '../db/repos/items';
import { listByKind } from '../db/repos/templates';
import type { CategoryRow, LoreItemRow, MdTemplateRow } from '../db/types';
import { previewText } from '../lib/plaintext';
import type { RefKind } from '../lib/refs';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { SearchInput } from './SearchInput';

export type RefPickerSelection = { kind: RefKind; id: string; title: string };

type Props = {
  visible: boolean;
  bookId: string;
  /** Sources to offer; defaults to cards only. */
  sources?: RefKind[];
  onSelect: (item: RefPickerSelection) => void;
  onClose: () => void;
};

export function RefPicker({
  visible,
  bookId,
  sources = ['card'],
  onSelect,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const allowCards = sources.includes('card');
  const allowTemplates = sources.includes('template');

  const [source, setSource] = useState<RefKind>(allowCards ? 'card' : 'template');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [items, setItems] = useState<LoreItemRow[]>([]);
  const [templates, setTemplates] = useState<MdTemplateRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setQuery('');
    setItems([]);
    setCategoryId(null);
    setSource(allowCards ? 'card' : 'template');
  }, [visible, allowCards]);

  useEffect(() => {
    if (!visible || !allowCards) {
      return;
    }
    let active = true;
    (async () => {
      const db = await getDb();
      const rows = await listLoreCategories(db, bookId);
      if (!active) {
        return;
      }
      setCategories(rows);
      setCategoryId(current =>
        current && rows.some(row => row.id === current) ? current : rows[0]?.id ?? null,
      );
    })().catch(error => console.log('[Moxia] load ref categories failed', error));
    return () => {
      active = false;
    };
  }, [visible, bookId, allowCards]);

  useEffect(() => {
    if (!visible || !allowTemplates) {
      setTemplates([]);
      return;
    }
    let active = true;
    (async () => {
      const db = await getDb();
      const rows = await listByKind(db, 'skeleton');
      if (active) {
        setTemplates(rows);
      }
    })().catch(error => console.log('[Moxia] load ref templates failed', error));
    return () => {
      active = false;
    };
  }, [visible, allowTemplates]);

  useEffect(() => {
    if (!visible || !allowCards || source !== 'card') {
      return;
    }
    const term = query.trim();
    if (!term && !categoryId) {
      setItems([]);
      return;
    }
    let active = true;
    setLoading(true);
    (async () => {
      const db = await getDb();
      const rows = term
        ? await searchByBook(db, bookId, term)
        : await listByCategory(db, categoryId ?? '');
      if (!active) {
        return;
      }
      setItems(rows);
      setLoading(false);
    })().catch(error => {
      console.log('[Moxia] search refs failed', error);
      if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [visible, bookId, categoryId, query, allowCards, source]);

  const handleSelect = useCallback(
    (item: LoreItemRow) => {
      onSelect({ kind: 'card', id: item.id, title: item.title });
      onClose();
    },
    [onSelect, onClose],
  );

  const handleSelectTemplate = useCallback(
    (template: MdTemplateRow) => {
      onSelect({ kind: 'template', id: template.id, title: template.name });
      onClose();
    },
    [onSelect, onClose],
  );

  const searching = query.trim().length > 0;

  const visibleTemplates = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return templates;
    }
    return templates.filter(template => template.name.toLowerCase().includes(term));
  }, [templates, query]);

  const showSourceToggle = allowCards && allowTemplates;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.container,
          { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom },
        ]}>
        <View style={styles.header}>
          <Text style={styles.title}>插入关联</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.close}>✕</Text>
          </Pressable>
        </View>

        {showSourceToggle ? (
          <View style={styles.sources}>
            {(['card', 'template'] as RefKind[]).map(kind => {
              const active = source === kind;
              return (
                <Pressable
                  key={kind}
                  onPress={() => {
                    setSource(kind);
                    setQuery('');
                  }}
                  style={[styles.tab, active && styles.tabActive]}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {kind === 'card' ? '卡片' : '模板'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <SearchInput
          value={query}
          onChangeText={setQuery}
          placeholder={source === 'card' ? '搜索全书卡片标题或正文' : '搜索骨架模板名称'}
          style={styles.search}
        />

        {source === 'card' ? (
          <>
            {searching ? null : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.tabsScroll}
                contentContainerStyle={styles.tabs}>
                {categories.map(category => {
                  const active = category.id === categoryId;
                  return (
                    <Pressable
                      key={category.id}
                      onPress={() => setCategoryId(category.id)}
                      style={[styles.tab, active && styles.tabActive]}>
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>
                        {category.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {loading ? (
              <View style={styles.center}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : items.length === 0 ? (
              <View style={styles.center}>
                <Text style={styles.empty}>
                  {searching ? '没有匹配的卡片' : '该分类还没有卡片'}
                </Text>
              </View>
            ) : (
              <FlatList
                data={items}
                keyExtractor={item => item.id}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.list}
                renderItem={({ item }) => {
                  const preview = previewText(item.content_md, 50);
                  return (
                    <Pressable
                      onPress={() => handleSelect(item)}
                      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {preview ? (
                        <Text style={styles.rowPreview} numberOfLines={1}>
                          {preview}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            )}
          </>
        ) : visibleTemplates.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.empty}>
              {searching ? '没有匹配的模板' : '还没有骨架模板'}
            </Text>
          </View>
        ) : (
          <FlatList
            data={visibleTemplates}
            keyExtractor={template => template.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            renderItem={({ item }) => {
              const preview = previewText(item.content, 50);
              return (
                <Pressable
                  onPress={() => handleSelectTemplate(item)}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {preview ? (
                    <Text style={styles.rowPreview} numberOfLines={1}>
                      {preview}
                    </Text>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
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
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  close: {
    color: colors.textMuted,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  sources: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  search: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  tabsScroll: {
    flexGrow: 0,
    flexShrink: 0,
    maxHeight: 52,
  },
  tabs: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  tabActive: {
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rowPressed: {
    opacity: 0.85,
  },
  rowTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  rowPreview: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
  },
});
