import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DiffView } from '../../components/DiffView';
import { EmptyState } from '../../components/EmptyState';
import { getDb } from '../../db/db';
import { getChapter, updateChapterContent } from '../../db/repos/chapters';
import { createFromChapter, getVersion } from '../../db/repos/versions';
import type { ChapterRow, ChapterVersion } from '../../db/types';
import { buildDiff } from '../../lib/diff';
import { relativeTime } from '../../lib/time';
import type { ChaptersStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'VersionDiff'>;
type Route = RouteProp<ChaptersStackParamList, 'VersionDiff'>;

export function VersionDiffScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { chapterId, versionId, againstVersionId } = route.params;

  const [version, setVersion] = useState<ChapterVersion | null>(null);
  const [against, setAgainst] = useState<ChapterVersion | null>(null);
  const [chapter, setChapter] = useState<ChapterRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [changesOnly, setChangesOnly] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    const db = await getDb();
    const target = await getVersion(db, versionId);
    const other = againstVersionId ? await getVersion(db, againstVersionId) : null;
    const current = await getChapter(db, chapterId);
    setVersion(target);
    setAgainst(other);
    setChapter(current);
  }, [chapterId, versionId, againstVersionId]);

  useEffect(() => {
    load()
      .catch(error => console.log('[Moxia] load version diff failed', error))
      .finally(() => setLoading(false));
  }, [load]);

  const compareCurrent = !againstVersionId;
  const oldText = version?.content ?? '';
  const newText = compareCurrent ? chapter?.content ?? '' : against?.content ?? '';

  const segments = useMemo(() => buildDiff(oldText, newText), [oldText, newText]);

  const oldLabel = version ? relativeTime(version.created_at) : '版本';
  const newLabel = compareCurrent
    ? '当前'
    : against
      ? relativeTime(against.created_at)
      : '版本';

  const handleRollback = useCallback(
    async (checked: boolean) => {
      if (!version) {
        return;
      }
      try {
        const db = await getDb();
        if (checked) {
          await createFromChapter(db, chapterId, 'rollback');
        }
        await updateChapterContent(db, chapterId, version.content, version.word_count);
        setConfirmOpen(false);
        navigation.goBack();
      } catch (error) {
        console.log('[Moxia] rollback failed', error);
      }
    },
    [version, chapterId, navigation],
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!version) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
        <EmptyState title="版本不存在" body="该版本可能已被删除。" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>
          差异 · {oldLabel} → {newLabel}
        </Text>
        <Pressable
          onPress={() => setChangesOnly(value => !value)}
          style={[styles.toggle, changesOnly && styles.toggleActive]}
          accessibilityRole="switch"
          accessibilityState={{ checked: changesOnly }}>
          <Text style={[styles.toggleText, changesOnly && styles.toggleTextActive]}>仅变更</Text>
        </Pressable>
      </View>

      <DiffView
        segments={segments}
        emptyHint={compareCurrent ? '与当前正文没有差异' : '两个版本没有差异'}
        changesOnly={changesOnly}
        onChangeOnlyChange={setChangesOnly}
        hideToggle
      />

      {compareCurrent && segments.length > 0 ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
          <Button label="回滚到此版本" onPress={() => setConfirmOpen(true)} />
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmOpen}
        title="回滚到此版本？"
        message="当前正文将被该版本覆盖。"
        confirmLabel="回滚"
        checkboxLabel="先把当前正文存为版本"
        checkboxDefault
        onConfirm={handleRollback}
        onCancel={() => setConfirmOpen(false)}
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
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  toggle: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  toggleActive: {
    backgroundColor: colors.accent,
  },
  toggleText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: colors.onAccent,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
});
