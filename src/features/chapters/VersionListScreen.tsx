import { memo, useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/EmptyState';
import { PromptDialog } from '../../components/PromptDialog';
import { getDb } from '../../db/db';
import { getChapter, getChapterPosition } from '../../db/repos/chapters';
import {
  deleteVersion,
  listVersionSummaries,
  setVersionNote,
  type ChapterVersionSummary,
} from '../../db/repos/versions';
import type { ChapterRow } from '../../db/types';
import { formatWordCount } from '../../lib/format';
import { relativeTime } from '../../lib/time';
import type { ChaptersStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'VersionList'>;
type Route = RouteProp<ChaptersStackParamList, 'VersionList'>;

/** Compact one-line label used for action-sheet titles. */
function versionSummary(version: ChapterVersionSummary): string {
  const label = version.note ? `「${version.note}」` : relativeTime(version.created_at);
  return `${label} · ${formatWordCount(version.word_count)} 字`;
}

const keyExtractor = (item: ChapterVersionSummary) => item.id;

type VersionRowProps = {
  item: ChapterVersionSummary;
  onOpen: (version: ChapterVersionSummary) => void;
  onMenu: (version: ChapterVersionSummary | null) => void;
};

const VersionRowView = memo(function VersionRow({ item, onOpen, onMenu }: VersionRowProps) {
  return (
    <Pressable
      onPress={() => onOpen(item)}
      onLongPress={() => onMenu(item)}
      delayLongPress={300}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text style={[styles.rowNote, !item.note && styles.rowNoteEmpty]} numberOfLines={1}>
            {item.note || '无备注'}
          </Text>
          <Text style={styles.rowMeta}>{formatWordCount(item.word_count)} 字</Text>
        </View>
        <Text style={styles.rowTime}>{relativeTime(item.created_at)}</Text>
      </View>
      <Text style={styles.rowChevron}>›</Text>
    </Pressable>
  );
});

export function VersionListScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();
  const { chapterId } = route.params;

  const [chapter, setChapter] = useState<ChapterRow | null>(null);
  const [chapterNumber, setChapterNumber] = useState<number | null>(null);
  const [versions, setVersions] = useState<ChapterVersionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [menuVersion, setMenuVersion] = useState<ChapterVersionSummary | null>(null);
  const [compareSource, setCompareSource] = useState<ChapterVersionSummary | null>(null);
  const [noteVersion, setNoteVersion] = useState<ChapterVersionSummary | null>(null);
  const [deletingVersion, setDeletingVersion] = useState<ChapterVersionSummary | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const [current, position, rows] = await Promise.all([
      getChapter(db, chapterId),
      bookId ? getChapterPosition(db, bookId, chapterId) : Promise.resolve(null),
      listVersionSummaries(db, chapterId),
    ]);
    setChapter(current);
    setChapterNumber(position);
    setVersions(rows);
  }, [bookId, chapterId]);

  useFocusEffect(
    useCallback(() => {
      load()
        .catch(error => console.log('[Moxia] load versions failed', error))
        .finally(() => setLoading(false));
    }, [load]),
  );

  const handleSetNote = useCallback(
    async (note: string) => {
      if (!noteVersion) {
        return;
      }
      const db = await getDb();
      await setVersionNote(db, noteVersion.id, note);
      setNoteVersion(null);
      await load();
    },
    [noteVersion, load],
  );

  const handleDelete = useCallback(async () => {
    if (!deletingVersion) {
      return;
    }
    const db = await getDb();
    await deleteVersion(db, deletingVersion.id);
    setDeletingVersion(null);
    await load();
  }, [deletingVersion, load]);

  const openDiff = useCallback(
    (version: ChapterVersionSummary, againstVersionId?: string) => {
      navigation.navigate('VersionDiff', {
        chapterId,
        versionId: version.id,
        againstVersionId,
      });
    },
    [navigation, chapterId],
  );

  const otherVersions = menuVersion
    ? versions.filter(version => version.id !== menuVersion.id)
    : [];

  const menuItems: ActionSheetItem[] = menuVersion
    ? [
        ...(otherVersions.length > 0
          ? [
              {
                label: '与另一版本对比',
                onPress: () => setCompareSource(menuVersion),
              },
            ]
          : []),
        { label: '修改备注', onPress: () => setNoteVersion(menuVersion) },
        {
          label: '删除',
          onPress: () => setDeletingVersion(menuVersion),
          destructive: true,
        },
      ]
    : [];

  const compareItems: ActionSheetItem[] = compareSource
    ? versions
        .filter(version => version.id !== compareSource.id)
        .map(version => ({
          label: versionSummary(version),
          onPress: () => openDiff(compareSource, version.id),
        }))
    : [];

  const renderVersion = useCallback(
    ({ item }: { item: ChapterVersionSummary }) => (
      <VersionRowView item={item} onOpen={openDiff} onMenu={setMenuVersion} />
    ),
    [openDiff],
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!chapter) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
        <EmptyState title="章节不存在" body="该章节可能已被删除。" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>
          {chapterNumber ? `第 ${chapterNumber} 章 · 版本历史` : '版本历史'}
        </Text>
      </View>

      <View style={styles.currentRow}>
        <View style={styles.currentInfo}>
          <Text style={styles.currentLabel}>当前正文</Text>
          <Text style={styles.currentMeta}>{formatWordCount(chapter.word_count)} 字</Text>
        </View>
        <Text style={styles.currentTime}>{relativeTime(chapter.updated_at)}</Text>
      </View>

      {versions.length === 0 ? (
        <View style={styles.hintWrap}>
          <Text style={styles.hintText}>还没有版本。在章节编辑器菜单里点「存为版本」保存当前正文。</Text>
        </View>
      ) : (
        <FlatList
          data={versions}
          keyExtractor={keyExtractor}
          renderItem={renderVersion}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ActionSheet
        visible={menuVersion !== null}
        items={menuItems}
        onClose={() => setMenuVersion(null)}
      />

      <ActionSheet
        visible={compareSource !== null}
        items={compareItems}
        onClose={() => setCompareSource(null)}
      />

      <PromptDialog
        visible={noteVersion !== null}
        title="版本备注"
        initialValue={noteVersion?.note ?? ''}
        placeholder="备注（可留空清除）"
        confirmLabel="保存"
        allowEmpty
        onConfirm={handleSetNote}
        onCancel={() => setNoteVersion(null)}
      />

      <ConfirmDialog
        visible={deletingVersion !== null}
        title="删除这个版本？"
        message="删除后无法恢复。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeletingVersion(null)}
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
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  currentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  currentInfo: {
    flex: 1,
  },
  currentLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  currentMeta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  currentTime: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  hintWrap: {
    padding: spacing.xl,
  },
  hintText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    textAlign: 'center',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowPressed: {
    opacity: 0.85,
  },
  rowBody: {
    flex: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  rowNote: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  rowNoteEmpty: {
    color: colors.textMuted,
    fontWeight: '600',
  },
  rowMeta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  rowTime: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 4,
  },
  rowChevron: {
    color: colors.textMuted,
    fontSize: fontSize.xl,
    marginLeft: spacing.md,
  },
});
