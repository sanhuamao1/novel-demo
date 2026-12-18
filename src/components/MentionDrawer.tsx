import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from './BottomSheet';
import { CheckIcon } from './CheckIcon';
import { Button } from './Button';
import { useToast } from './Toast';
import { getDb } from '../db/db';
import {
  listMentionTargets,
  listMentionsForSource,
  replaceSourceMentions,
} from '../db/repos/mentions';
import type { ContentMentionRow, MentionSourceType } from '../db/types';
import {
  activeMentions,
  countTermOccurrences,
  findMentionMatches,
  type MentionTarget,
} from '../lib/mentions';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  visible: boolean;
  bookId: string;
  sourceType: MentionSourceType;
  sourceId: string;
  content: string;
  onClose: () => void;
  /** Called after a confirmed save (replaces previous mentions). */
  onSaved: () => void;
};

type DraftRow = {
  mentionText: string;
  occurrenceCount: number;
  candidates: MentionTarget[];
  targetId: string | null;
  checked: boolean;
};

const CHECK_SIZE = 20;

function targetLabel(target: MentionTarget): string {
  return `${target.categoryName}-${target.title}`;
}

export function MentionDrawer({
  visible,
  bookId,
  sourceType,
  sourceId,
  content,
  onClose,
  onSaved,
}: Props) {
  const toast = useToast();
  const [savedRows, setSavedRows] = useState<ContentMentionRow[]>([]);
  const [targets, setTargets] = useState<MentionTarget[]>([]);
  const [results, setResults] = useState<DraftRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);

  const targetById = useMemo(() => {
    const map = new Map<string, MentionTarget>();
    for (const target of targets) {
      map.set(target.id, target);
    }
    return map;
  }, [targets]);

  const loadExisting = useCallback(async () => {
    setLoading(true);
    try {
      const db = await getDb();
      const [rows, allTargets] = await Promise.all([
        listMentionsForSource(db, sourceType, sourceId),
        listMentionTargets(db, bookId),
      ]);
      setSavedRows(rows);
      setTargets(allTargets);
    } catch (error) {
      console.log('[Moxia] load mentions failed', error);
    } finally {
      setLoading(false);
    }
  }, [bookId, sourceType, sourceId]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setResults(null);
    setScanning(false);
    setSaving(false);
    setSavedRows([]);
    setTargets([]);
    loadExisting().catch(() => {});
  }, [visible, loadExisting]);

  const activeSaved = useMemo(
    () => activeMentions(content, savedRows),
    [content, savedRows],
  );

  const handleScan = useCallback(async () => {
    if (scanning) {
      return;
    }
    setScanning(true);
    try {
      const db = await getDb();
      const [allTargets, saved] = await Promise.all([
        listMentionTargets(db, bookId),
        listMentionsForSource(db, sourceType, sourceId),
      ]);
      setTargets(allTargets);
      setSavedRows(saved);
      const candidatesTargets =
        sourceType === 'lore_item'
          ? allTargets.filter(target => target.id !== sourceId)
          : allTargets;
      const matches = findMentionMatches(content, candidatesTargets);
      const savedTargetByText = new Map<string, string>();
      for (const row of saved) {
        savedTargetByText.set(row.mention_text, row.target_item_id);
      }
      setResults(
        matches.map(match => {
          const savedTarget = savedTargetByText.get(match.mentionText);
          if (match.candidates.length === 1) {
            return {
              mentionText: match.mentionText,
              occurrenceCount: match.occurrenceCount,
              candidates: match.candidates,
              targetId: match.candidates[0].id,
              checked: true,
            };
          }
          const hasSaved =
            savedTarget !== undefined &&
            match.candidates.some(candidate => candidate.id === savedTarget);
          return {
            mentionText: match.mentionText,
            occurrenceCount: match.occurrenceCount,
            candidates: match.candidates,
            targetId: hasSaved ? savedTarget : null,
            checked: hasSaved,
          };
        }),
      );
    } catch (error) {
      console.log('[Moxia] scan mentions failed', error);
      toast.error('识别失败，请稍后重试。');
    } finally {
      setScanning(false);
    }
  }, [scanning, bookId, sourceType, sourceId, content, toast]);

  const checkedCount = useMemo(() => {
    if (!results) {
      return 0;
    }
    const ids = new Set<string>();
    for (const row of results) {
      if (row.checked && row.targetId) {
        ids.add(row.targetId);
      }
    }
    return ids.size;
  }, [results]);

  const toggleRow = useCallback((index: number) => {
    setResults(current => {
      if (!current) {
        return current;
      }
      const row = current[index];
      if (!row || !row.targetId) {
        return current;
      }
      return current.map((item, i) =>
        i === index ? { ...item, checked: !item.checked } : item,
      );
    });
  }, []);

  const chooseCandidate = useCallback((index: number, targetId: string | null) => {
    setResults(current => {
      if (!current) {
        return current;
      }
      return current.map((item, i) =>
        i === index
          ? {
              ...item,
              targetId,
              checked: targetId !== null,
            }
          : item,
      );
    });
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!results || saving) {
      return;
    }
    const mentions = results
      .filter((row): row is DraftRow & { targetId: string } => row.checked && row.targetId !== null)
      .map(row => ({
        targetItemId: row.targetId,
        mentionText: row.mentionText,
        occurrenceCount: row.occurrenceCount,
      }));
    setSaving(true);
    try {
      const db = await getDb();
      await replaceSourceMentions(db, {
        bookId,
        sourceType,
        sourceId,
        mentions,
      });
      toast.success(mentions.length > 0 ? `已关联 ${checkedCount} 张卡片` : '已清空引用');
      onSaved();
      onClose();
    } catch (error) {
      console.log('[Moxia] save mentions failed', error);
      toast.error('保存引用失败，请稍后重试。');
      setSaving(false);
    }
  }, [results, saving, bookId, sourceType, sourceId, toast, onSaved, onClose, checkedCount]);

  const scanned = results !== null;

  return (
    <BottomSheet visible={visible} onClose={onClose} handle style={styles.sheet}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>引用</Text>
          <Text style={styles.subtitle}>
            {scanned
              ? '勾选要关联的卡片，确认后覆盖原有引用'
              : '识别正文中的卡片名称与别名'}
          </Text>
        </View>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="关闭">
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.scanRow}>
        <Pressable
          onPress={() => {
            handleScan().catch(error => console.log('[Moxia] scan mentions failed', error));
          }}
          disabled={scanning}
          hitSlop={6}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.scanButton,
            (pressed || scanning) && styles.pressed,
          ]}>
          <Text style={styles.scanButtonText}>
            {scanning ? '识别中…' : scanned ? '重新识别' : '识别引用'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled>
        {!scanned ? (
          loading ? (
            <Text style={styles.empty}>加载中…</Text>
          ) : activeSaved.length === 0 ? (
            <Text style={styles.empty}>还没有确认的引用。点击「识别引用」开始扫描。</Text>
          ) : (
            <>
              <Text style={styles.sectionLabel}>已确认引用</Text>
              {activeSaved.map(item => {
                const target = targetById.get(item.targetId);
                const count = countTermOccurrences(content, item.text);
                return (
                  <View key={item.row.id} style={styles.row}>
                    <View style={[styles.checkbox, styles.checkboxOn]}>
                      <CheckIcon color={colors.onAccent} size={14} />
                    </View>
                    <Text style={styles.mentionText} numberOfLines={1}>
                      {item.text}
                    </Text>
                    <Text style={styles.targetLabel} numberOfLines={1}>
                      {target ? `[${targetLabel(target)}]` : '[卡片]'}
                    </Text>
                    <Text style={styles.count}>×{count}</Text>
                  </View>
                );
              })}
            </>
          )
        ) : results.length === 0 ? (
          <Text style={styles.empty}>正文中未识别到卡片名称</Text>
        ) : (
          results.map((row, index) => {
            const ambiguous = row.candidates.length > 1;
            const selected = row.candidates.find(candidate => candidate.id === row.targetId);
            return (
              <View key={row.mentionText} style={styles.resultBlock}>
                <View style={styles.row}>
                  <Pressable
                    onPress={() => toggleRow(index)}
                    disabled={!row.targetId}
                    hitSlop={6}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: row.checked }}
                    style={[
                      styles.checkbox,
                      row.checked && styles.checkboxOn,
                      !row.targetId && styles.checkboxDisabled,
                    ]}>
                    {row.checked ? <CheckIcon color={colors.onAccent} size={14} /> : null}
                  </Pressable>
                  <Text style={styles.mentionText} numberOfLines={1}>
                    {row.mentionText}
                  </Text>
                  {ambiguous ? (
                    <Text style={styles.warn}>!</Text>
                  ) : null}
                  <Text style={styles.targetLabel} numberOfLines={1}>
                    {selected ? `[${targetLabel(selected)}]` : `[匹配到 ${row.candidates.length} 张卡片]`}
                  </Text>
                  <Text style={styles.count}>×{row.occurrenceCount}</Text>
                </View>
                {ambiguous ? (
                  <View style={styles.candidates}>
                    {row.candidates.map(candidate => {
                      const active = row.targetId === candidate.id;
                      return (
                        <Pressable
                          key={candidate.id}
                          onPress={() => chooseCandidate(index, candidate.id)}
                          style={styles.candidateRow}>
                          <View style={[styles.radio, active && styles.radioOn]}>
                            {active ? <View style={styles.radioDot} /> : null}
                          </View>
                          <Text
                            style={[styles.candidateText, active && styles.candidateTextActive]}
                            numberOfLines={1}>
                            [{targetLabel(candidate)}]
                          </Text>
                        </Pressable>
                      );
                    })}
                    <Pressable
                      onPress={() => chooseCandidate(index, null)}
                      style={styles.candidateRow}>
                      <View style={[styles.radio, row.targetId === null && styles.radioOn]}>
                        {row.targetId === null ? <View style={styles.radioDot} /> : null}
                      </View>
                      <Text style={styles.candidateText}>不关联</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {scanned ? (
        <View style={styles.actions}>
          <Button
            label="取消"
            variant="secondary"
            onPress={onClose}
            style={styles.action}
          />
          <Button
            label={saving ? '保存中…' : `确认 ${checkedCount} 张`}
            onPress={() => {
              handleConfirm().catch(error => console.log('[Moxia] confirm mentions failed', error));
            }}
            disabled={saving}
            style={styles.action}
          />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    maxHeight: '82%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  close: {
    color: colors.textMuted,
    fontSize: fontSize.lg,
    fontWeight: '700',
    paddingTop: 2,
  },
  scanRow: {
    flexDirection: 'row',
    marginTop: spacing.md,
  },
  scanButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  scanButtonText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.6,
  },
  scroll: {
    marginTop: spacing.sm,
  },
  scrollContent: {
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    paddingVertical: spacing.xl,
    textAlign: 'center',
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  resultBlock: {
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  checkbox: {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkboxDisabled: {
    opacity: 0.5,
  },
  mentionText: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
    flexShrink: 1,
  },
  warn: {
    color: colors.warning,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  targetLabel: {
    flex: 1,
    color: colors.accent,
    fontSize: fontSize.xs,
    textAlign: 'right',
  },
  count: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    minWidth: 28,
    textAlign: 'right',
  },
  candidates: {
    marginLeft: CHECK_SIZE + spacing.sm,
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 2,
  },
  radio: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.accent,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  candidateText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  candidateTextActive: {
    color: colors.text,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  action: {
    flex: 1,
  },
});
