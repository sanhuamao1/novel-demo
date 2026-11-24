import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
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
import { PromptDialog } from '../../components/PromptDialog';
import { getDb } from '../../db/db';
import { deleteBook, listBooks, renameBook } from '../../db/repos/books';
import type { BookWithStats } from '../../db/types';
import { BOOK_STATUS_LABEL, formatWordCount } from '../../lib/format';
import { relativeTime } from '../../lib/time';
import type { RootStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Shelf'>;

const COVER_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444'];

function coverColor(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) {
    sum += seed.charCodeAt(i);
  }
  return COVER_COLORS[sum % COVER_COLORS.length];
}

export function ShelfScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId: currentBookId, selectBook } = useCurrentBook();

  const [books, setBooks] = useState<BookWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  const [menuBook, setMenuBook] = useState<BookWithStats | null>(null);
  const [renaming, setRenaming] = useState<BookWithStats | null>(null);
  const [deleting, setDeleting] = useState<BookWithStats | null>(null);

  const cardWidth = (width - spacing.lg * 2 - spacing.md) / 2;

  const load = useCallback(async () => {
    const db = await getDb();
    const rows = await listBooks(db);
    setBooks(rows);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => {
        console.log('[Moxia] load books failed', error);
        setLoading(false);
      });
    }, [load]),
  );

  const openBook = useCallback(
    async (book: BookWithStats) => {
      await selectBook(book.id);
      navigation.navigate('Main');
    },
    [navigation, selectBook],
  );

  const handleRename = useCallback(
    async (title: string) => {
      if (!renaming) {
        return;
      }
      const db = await getDb();
      await renameBook(db, renaming.id, title);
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
    const wasCurrent = currentBookId === deleting.id;
    await deleteBook(db, deleting.id);
    setDeleting(null);
    if (wasCurrent) {
      await selectBook(null);
      // Drop the stale workbench so back from the shelf doesn't land on it.
      navigation.reset({ index: 0, routes: [{ name: 'Shelf' }] });
      return;
    }
    await load();
  }, [deleting, currentBookId, selectBook, navigation, load]);

  const menuItems: ActionSheetItem[] = menuBook
    ? [
        { label: '重命名', onPress: () => setRenaming(menuBook) },
        {
          label: '导出本书',
          onPress: () => Alert.alert('即将开放', '导出功能将在后续版本提供。'),
        },
        { label: '删除', onPress: () => setDeleting(menuBook), destructive: true },
      ]
    : [];

  const renderBook = ({ item }: { item: BookWithStats }) => (
    <Pressable
      onPress={() => openBook(item)}
      onLongPress={() => setMenuBook(item)}
      delayLongPress={300}
      style={({ pressed }) => [styles.card, { width: cardWidth }, pressed && styles.cardPressed]}>
      <View style={[styles.cover, { backgroundColor: coverColor(item.title) }]}>
        <Text style={styles.coverText}>{item.title.slice(0, 1) || '书'}</Text>
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>
        {item.title}
      </Text>
      <Text style={styles.cardMeta} numberOfLines={1}>
        {BOOK_STATUS_LABEL[item.status]} · {formatWordCount(item.word_count)} 字
      </Text>
      <Text style={styles.cardTime}>{relativeTime(item.last_active_at)}</Text>
    </Pressable>
  );

  const footer = (
    <View style={[styles.footerRow, { width: cardWidth * 2 + spacing.md }]}>
      <Pressable
        onPress={() => Alert.alert('即将开放', 'AI 帮我起书将在后续版本提供。')}
        style={({ pressed }) => [styles.endCard, styles.endCardDisabled, pressed && styles.cardPressed]}>
        <Text style={styles.endCardGlyph}>✦</Text>
        <Text style={styles.endCardTitleMuted}>AI 帮我起书</Text>
      </Pressable>
      <Pressable
        onPress={() => navigation.navigate('BookForm')}
        style={({ pressed }) => [styles.endCard, pressed && styles.cardPressed]}>
        <Text style={styles.endCardGlyph}>＋</Text>
        <Text style={styles.endCardTitle}>新建作品</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.header}>
        <Text style={styles.title}>书架</Text>
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : books.length === 0 ? (
        <EmptyState
          title="还没有作品，从第一本开始"
          body="手动新建一本书，或让 AI 帮你一起构思。"
          primaryLabel="手动新建"
          onPrimary={() => navigation.navigate('BookForm')}
          secondaryLabel="AI 帮我起书"
          onSecondary={() => Alert.alert('即将开放', 'AI 帮我起书将在后续版本提供。')}
        />
      ) : (
        <FlatList
          data={books}
          keyExtractor={item => item.id}
          renderItem={renderBook}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
          ListFooterComponent={footer}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={menuBook !== null}
        title={menuBook?.title}
        items={menuItems}
        onClose={() => setMenuBook(null)}
      />

      <PromptDialog
        visible={renaming !== null}
        title="重命名作品"
        initialValue={renaming?.title ?? ''}
        placeholder="书名"
        onConfirm={handleRename}
        onCancel={() => setRenaming(null)}
      />

      <ConfirmDialog
        visible={deleting !== null}
        title={`删除《${deleting?.title ?? ''}》？`}
        message="作品、章节与全部设定将被永久删除，无法恢复。"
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
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  row: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  cardPressed: {
    opacity: 0.85,
  },
  cover: {
    height: 96,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverText: {
    color: '#ffffff',
    fontSize: 40,
    fontWeight: '800',
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    marginTop: spacing.sm,
  },
  cardMeta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  cardTime: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  endCard: {
    flex: 1,
    minHeight: 150,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  endCardDisabled: {
    borderColor: colors.border,
  },
  endCardGlyph: {
    color: colors.accent,
    fontSize: 28,
    fontWeight: '800',
  },
  endCardTitle: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  endCardTitleMuted: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
    marginTop: spacing.sm,
    textAlign: 'center',
  },
});
