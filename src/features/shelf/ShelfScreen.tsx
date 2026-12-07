import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ChevronIcon } from '../../components/CopyIcon';
import { HistoryIcon } from '../../components/HistoryIcon';
import { PromptDialog } from '../../components/PromptDialog';
import { useToast } from '../../components/Toast';
import { SettingIcon } from '../settings/SettingsIcons';
import { AiIcon } from '../../nav/TabIcons';
import { getDb } from '../../db/db';
import { isAiConfigured } from '../../db/repos/aiConfigs';
import { deleteBook, listBooks, renameBook } from '../../db/repos/books';
import type { BookWithStats } from '../../db/types';
import { SessionSwitcherSheet } from '../ai/SessionSwitcherSheet';
import { BOOK_STATUS_LABEL, formatWordCount } from '../../lib/format';
import { relativeTime } from '../../lib/time';
import type { RootStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Shelf'>;

const COVER_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444'];

/** Simple plus glyph for the empty-shelf "手动新建" card. */
function PlusGlyph({ color, size = 20 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1="12" y1="5" x2="12" y2="19" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="5" y1="12" x2="19" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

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
  const toast = useToast();

  const [books, setBooks] = useState<BookWithStats[]>([]);
  const [loading, setLoading] = useState(true);

  const [menuBook, setMenuBook] = useState<BookWithStats | null>(null);
  const [renaming, setRenaming] = useState<BookWithStats | null>(null);
  const [deleting, setDeleting] = useState<BookWithStats | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const cardWidth = (width - spacing.lg * 2 - spacing.md) / 2;

  /** Route to AI config first when no provider/model is configured. */
  const ensureAi = useCallback(async (): Promise<boolean> => {
    const db = await getDb();
    if (await isAiConfigured(db)) {
      return true;
    }
    toast.info('请先配置一个 AI 模型。');
    navigation.navigate('AiConfigList');
    return false;
  }, [navigation, toast]);

  const openBookIdea = useCallback(async () => {
    if (await ensureAi()) {
      navigation.navigate('BookIdea');
    }
  }, [ensureAi, navigation]);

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
          onPress: () => toast.info('导出功能将在后续版本提供。'),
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

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.header}>
        <Text style={styles.title}>书架</Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => navigation.navigate('AiConfigList')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="AI 配置"
            style={({ pressed }) => [styles.headerIcon, pressed && styles.cardPressed]}>
            <SettingIcon name="ai" color={colors.accent} size={20} />
          </Pressable>
          <Pressable
            onPress={() => setHistoryOpen(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="导向历史"
            style={({ pressed }) => [styles.headerIcon, pressed && styles.cardPressed]}>
            <HistoryIcon color={colors.accent} size={20} />
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : books.length === 0 ? (
        <View style={styles.emptyActions}>
          <Pressable
            onPress={() => navigation.navigate('BookForm')}
            style={({ pressed }) => [styles.emptyCard, pressed && styles.cardPressed]}>
            <View style={[styles.emptyIconWrap, styles.emptyIconPrimary]}>
              <PlusGlyph color={colors.onAccent} size={20} />
            </View>
            <View style={styles.emptyCardText}>
              <Text style={styles.emptyCardTitle}>手动新建</Text>
              <Text style={styles.emptyCardSub}>从空白开始写一本书</Text>
            </View>
            <ChevronIcon color={colors.textMuted} size={18} open={false} />
          </Pressable>

          <Pressable
            onPress={() => {
              openBookIdea().catch(error => console.log('[Moxia] open book idea failed', error));
            }}
            style={({ pressed }) => [styles.emptyCard, pressed && styles.cardPressed]}>
            <View style={[styles.emptyIconWrap, styles.emptyIconSecondary]}>
              <AiIcon color={colors.accent} size={18} />
            </View>
            <View style={styles.emptyCardText}>
              <Text style={styles.emptyCardTitle}>导向</Text>
              <Text style={styles.emptyCardSub}>分环节构思，逐层搭出作品</Text>
            </View>
            <ChevronIcon color={colors.textMuted} size={18} open={false} />
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={books}
          keyExtractor={item => item.id}
          renderItem={renderBook}
          numColumns={2}
          columnWrapperStyle={styles.row}
          ListHeaderComponent={
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>作品</Text>
              <View style={styles.sectionActions}>
                <Pressable
                  onPress={() => navigation.navigate('BookForm')}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="新建作品"
                  style={({ pressed }) => [styles.sectionButton, pressed && styles.cardPressed]}>
                  <PlusGlyph color={colors.accent} size={15} />
                  <Text style={styles.sectionButtonText}>新建</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    openBookIdea().catch(error =>
                      console.log('[Moxia] open book idea failed', error),
                    );
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="导向"
                  style={({ pressed }) => [styles.sectionButton, pressed && styles.cardPressed]}>
                  <AiIcon color={colors.accent} size={14} />
                  <Text style={styles.sectionButtonText}>导向</Text>
                </Pressable>
              </View>
            </View>
          }
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={menuBook !== null}
        title={menuBook?.title}
        items={menuItems}
        onClose={() => setMenuBook(null)}
      />

      <SessionSwitcherSheet
        visible={historyOpen}
        bookId={null}
        scope="global"
        activeSessionId={null}
        onSelect={session => {
          setHistoryOpen(false);
          navigation.navigate('BookIdea', { sessionId: session.id });
        }}
        onChanged={() => {}}
        onActiveDeleted={() => setHistoryOpen(false)}
        onClose={() => setHistoryOpen(false)}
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  sectionActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  sectionButtonText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActions: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  emptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
  },
  emptyIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconPrimary: {
    backgroundColor: colors.accent,
  },
  emptyIconSecondary: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  emptyCardText: {
    flex: 1,
    gap: 3,
  },
  emptyCardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  emptyCardSub: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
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
  endCardTitleMuted: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
    marginTop: spacing.sm,
    textAlign: 'center',
  },
});
