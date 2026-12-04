import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { CategoryIcon } from '../../components/CategoryIcon';
import { ChevronIcon } from '../../components/CopyIcon';
import { DiffBlock } from '../../components/DiffBlock';
import { MarkdownBlock } from '../../components/MarkdownView';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { getMessage, listMessages, mergeMessageMeta } from '../../db/repos/aiMessages';
import { getSession } from '../../db/repos/aiSessions';
import { listCategories } from '../../db/repos/categories';
import { getItem } from '../../db/repos/items';
import { adoptCards } from '../../lib/adoptCards';
import { resolveCardCategory, type CategoryLite } from '../../lib/adoptCards';
import { iconFor } from '../../lib/categoryIcon';
import { parseReply } from '../../lib/reply';
import type { ParsedCard } from '../../lib/cards';
import { cardIdsOf, parseTurnContext } from '../../lib/turnContext';
import { applyDiff, buildDiff, type Segment } from '../../lib/diff';
import type { RootStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList, 'CardReview'>;
type Route = RouteProp<RootStackParamList, 'CardReview'>;

type ReviewCard = {
  card: ParsedCard;
  isUpdate: boolean;
  invalidId: boolean;
  /** For update cards: the existing card's category (for grouping). */
  ownCategoryId: string | null;
  oldContent: string | null;
  /** Diff segments for an update card (empty for creates). */
  segments: Segment[];
};

type Group = { key: string; name: string; icon: string; indices: number[] };

function blockIdsOf(segments: Segment[]): string[] {
  return segments
    .filter((segment): segment is Extract<Segment, { kind: 'change' }> => segment.kind === 'change')
    .map(segment => segment.block.id);
}

/**
 * Inline, per-block diff review. Each change block has a checkbox; toggled-off
 * blocks stay at their old lines when the review is accepted. Equal/collapsed
 * lines are always kept.
 */
function ReviewDiff({
  segments,
  applied,
  onToggle,
}: {
  segments: Segment[];
  applied: Set<string>;
  onToggle: (id: string) => void;
}) {
  if (segments.length === 0) {
    return <Text style={styles.diffEmpty}>正文无变化</Text>;
  }
  return (
    <View>
      {segments.map((segment, index) => {
        if (segment.kind === 'equal') {
          return (
            <View key={`eq-${index}`}>
              {segment.lines.map((line, lineIndex) => (
                <Text key={`l-${lineIndex}`} style={styles.equalLine}>
                  {line.length > 0 ? line : ' '}
                </Text>
              ))}
            </View>
          );
        }
        if (segment.kind === 'collapsed') {
          return (
            <Text key={`col-${index}`} style={styles.collapsedText}>
              …… {segment.count} 段未变更 ……
            </Text>
          );
        }
        const on = applied.has(segment.block.id);
        return (
          <Pressable
            key={segment.block.id}
            onPress={() => onToggle(segment.block.id)}
            style={styles.blockRow}>
            <View style={[styles.blockCheck, on && styles.blockCheckOn]}>
              {on ? <Text style={styles.checkMark}>✓</Text> : null}
            </View>
            <View style={[styles.blockMain, !on && styles.blockOff]}>
              <DiffBlock block={segment.block} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CardReviewScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { messageId } = route.params;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bookId, setBookId] = useState<string | null>(null);
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [categories, setCategories] = useState<CategoryLite[]>([]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);
  /** Collapsed card indices (default: all expanded, per 灵感起书). */
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  /** Applied change-block ids per card index (update cards only). */
  const [appliedBlocks, setAppliedBlocks] = useState<Record<number, Set<string>>>({});

  const load = useCallback(async () => {
    const db = await getDb();
    const message = await getMessage(db, messageId);
    if (!message) {
      setLoading(false);
      return;
    }
    const reply = parseReply(message.content);
    if (reply.type !== 'cards') {
      setLoading(false);
      return;
    }
    const session = await getSession(db, message.session_id);
    // Valid update ids = every card tagged with `@` in this session up to (and
    // including) the user message that produced this reply.
    const allowedIds = new Set<string>();
    const sessionMessages = await listMessages(db, message.session_id);
    for (const row of sessionMessages) {
      if (row.id === messageId) {
        break;
      }
      if (row.role !== 'user') {
        continue;
      }
      for (const id of cardIdsOf(parseTurnContext(row.context_json).refs)) {
        allowedIds.add(id);
      }
    }
    const sessionBookId = session?.book_id ?? null;
    setBookId(sessionBookId);
    const cats = sessionBookId ? await listCategories(db, sessionBookId) : [];
    setCategories(cats.map(c => ({ id: c.id, name: c.name, icon: c.icon })));

    const reviewCards: ReviewCard[] = [];
    const applied: Record<number, Set<string>> = {};
    for (const card of reply.items) {
      const hasId = !!card.id;
      const validId = hasId && allowedIds.has(card.id as string);
      let oldContent: string | null = null;
      let segments: Segment[] = [];
      let ownCategoryId: string | null = null;
      if (validId) {
        const existing = await getItem(db, card.id as string);
        oldContent = existing?.content_md ?? '';
        ownCategoryId = existing?.category_id ?? null;
        segments = buildDiff(oldContent, card.contentMd);
      }
      const index = reviewCards.length;
      if (segments.length > 0) {
        applied[index] = new Set(blockIdsOf(segments));
      }
      reviewCards.push({
        card,
        isUpdate: validId,
        invalidId: hasId && !validId,
        ownCategoryId,
        oldContent,
        segments,
      });
    }
    setCards(reviewCards);
    setAppliedBlocks(applied);
    setSelected(new Set(reviewCards.map((_, index) => index)));
    setLoading(false);
  }, [messageId]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load card review failed', error);
      setLoading(false);
    });
  }, [load]);

  /** Category used for grouping & display (updates use their own card's). */
  const displayCategoryIdAt = useCallback(
    (index: number): string | null => {
      const item = cards[index];
      if (!item) {
        return null;
      }
      if (overrides[index]) {
        return overrides[index];
      }
      if (item.isUpdate) {
        return item.ownCategoryId;
      }
      return resolveCardCategory(item.card, categories);
    },
    [cards, overrides, categories],
  );

  /** Target category for adoption: updates adopt by id, so no target needed. */
  const categoryIdAt = useCallback(
    (index: number): string | null =>
      cards[index]?.isUpdate ? null : displayCategoryIdAt(index),
    [cards, displayCategoryIdAt],
  );

  const actionable = useCallback(
    (index: number): boolean => {
      const item = cards[index];
      if (!item) {
        return false;
      }
      return item.isUpdate || !!categoryIdAt(index);
    },
    [cards, categoryIdAt],
  );

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const index of selected) {
      if (actionable(index)) {
        count += 1;
      }
    }
    return count;
  }, [selected, actionable]);

  const stats = useMemo(() => {
    let updates = 0;
    for (const item of cards) {
      if (item.isUpdate) {
        updates += 1;
      }
    }
    return { total: cards.length, updates, creates: cards.length - updates };
  }, [cards]);

  const groups = useMemo<Group[]>(() => {
    const byCat = new Map<string, Group>();
    const order: string[] = [];
    cards.forEach((_, index) => {
      const categoryId = displayCategoryIdAt(index);
      const category = categoryId ? categories.find(c => c.id === categoryId) ?? null : null;
      const key = category ? category.id : '__unresolved__';
      if (!byCat.has(key)) {
        byCat.set(key, {
          key,
          name: category ? category.name : '待选择分类',
          icon: category ? iconFor(category) : 'file',
          indices: [],
        });
        order.push(key);
      }
      byCat.get(key)!.indices.push(index);
    });
    // Known categories first (in the book's order), unresolved last.
    const known = categories
      .map(c => c.id)
      .filter(id => byCat.has(id));
    const orderedKeys = [...known, ...order.filter(key => !known.includes(key))];
    return orderedKeys.map(key => byCat.get(key)!);
  }, [cards, categories, displayCategoryIdAt]);

  const toggle = useCallback((index: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }, []);

  const toggleCollapse = useCallback((index: number) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }, []);

  const toggleBlock = useCallback((index: number, blockId: string) => {
    setAppliedBlocks(prev => {
      const current = new Set(prev[index] ?? []);
      if (current.has(blockId)) {
        current.delete(blockId);
      } else {
        current.add(blockId);
      }
      return { ...prev, [index]: current };
    });
  }, []);

  /** Full new body for an update card, honoring its applied blocks. */
  const contentAt = useCallback(
    (index: number, acceptAll: boolean): string => {
      const item = cards[index];
      if (item.isUpdate) {
        const applied = appliedBlocks[index];
        return applyDiff(item.segments, acceptAll || !applied ? 'all' : applied);
      }
      return item.card.contentMd;
    },
    [cards, appliedBlocks],
  );

  const categoryItems: ActionSheetItem[] = useMemo(
    () =>
      categories.map(category => ({
        label: category.name,
        onPress: () => {
          const index = pickerIndex;
          setPickerIndex(null);
          if (index === null) {
            return;
          }
          setOverrides(prev => ({ ...prev, [index]: category.id }));
          setSelected(prev => new Set(prev).add(index));
        },
      })),
    [categories, pickerIndex],
  );

  const handleAccept = useCallback(
    async (all: boolean) => {
      if (!bookId || saving) {
        return;
      }
      const indices = cards
        .map((_, index) => index)
        .filter(index => (all || selected.has(index)) && actionable(index));
      if (indices.length === 0) {
        toast.info('没有可采纳的卡片。');
        return;
      }
      setSaving(true);
      try {
        const db = await getDb();
        const items = indices.map(index => {
          const item = cards[index];
          return {
            categoryId: categoryIdAt(index) ?? '',
            title: item.card.title,
            contentMd: contentAt(index, all),
            id: item.isUpdate ? item.card.id : undefined,
          };
        });
        const result = await adoptCards(db, { bookId, items });
        await mergeMessageMeta(db, messageId, { adopted: true });
        toast.success(
          `已采纳：新建 ${result.created} · 更新/覆盖 ${result.overwritten} · 跳过 ${result.skipped}`,
        );
        navigation.goBack();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '采纳失败，请稍后重试。');
      } finally {
        setSaving(false);
      }
    },
    [
      bookId,
      saving,
      cards,
      selected,
      actionable,
      categoryIdAt,
      contentAt,
      messageId,
      navigation,
      toast,
    ],
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>审核卡片</Text>
      </View>

      {cards.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.empty}>这条回复没有卡片。</Text>
        </View>
      ) : (
        <>
          <Text style={styles.summary}>
            共 {stats.total} 张 · 新建 {stats.creates} · 更新 {stats.updates}
          </Text>

          <ScrollView
            style={styles.list}
            contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 96 }]}
            showsVerticalScrollIndicator={false}>
            {groups.map(group => (
              <View key={group.key} style={styles.group}>
                <View style={styles.groupHeader}>
                  <CategoryIcon name={group.icon} size={16} color={colors.accent} />
                  <Text style={styles.groupTitle}>{group.name}</Text>
                  <Text style={styles.groupCount}>{group.indices.length}</Text>
                </View>

                {group.indices.map(index => {
                  const item = cards[index];
                  const checked = selected.has(index);
                  const canPick = actionable(index);
                  const categoryId = displayCategoryIdAt(index);
                  const categoryName = categories.find(c => c.id === categoryId)?.name;
                  const open = !collapsed.has(index);
                  return (
                    <View key={`${index}-${item.card.title}`} style={styles.card}>
                      <View style={styles.cardHeader}>
                        <Pressable
                          onPress={() => (canPick ? toggle(index) : setPickerIndex(index))}
                          hitSlop={8}
                          style={styles.checkboxHit}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked }}>
                          <View style={[styles.checkbox, checked && canPick && styles.checkboxOn]}>
                            {checked && canPick ? <Text style={styles.checkMark}>✓</Text> : null}
                          </View>
                        </Pressable>
                        <Pressable
                          onPress={() => toggleCollapse(index)}
                          style={({ pressed }) => [
                            styles.cardHeaderMain,
                            pressed && styles.pressed,
                          ]}>
                          <View style={styles.titleWrap}>
                            <View style={styles.titleRow}>
                              <Text
                                style={[
                                  styles.tag,
                                  item.isUpdate ? styles.tagUpdate : styles.tagNew,
                                ]}>
                                {item.isUpdate ? '更新' : '新建'}
                              </Text>
                              <Text style={styles.title} numberOfLines={1}>
                                {item.card.title}
                              </Text>
                            </View>
                            {item.isUpdate ? (
                              <Text style={styles.meta}>
                                {categoryName ? `${categoryName} · ` : ''}更新已有卡片
                              </Text>
                            ) : categoryName ? (
                              <Text style={styles.meta}>{categoryName}</Text>
                            ) : (
                              <Pressable onPress={() => setPickerIndex(index)} hitSlop={6}>
                                <Text style={styles.categoryMissing}>未匹配分类，点击选择</Text>
                              </Pressable>
                            )}
                            {item.invalidId ? (
                              <Text style={styles.categoryMissing}>id 不在关联中，按新建处理</Text>
                            ) : null}
                          </View>
                          <ChevronIcon open={open} color={colors.textMuted} size={18} />
                        </Pressable>
                      </View>

                      {open ? (
                        <View style={styles.body}>
                          {item.isUpdate ? (
                            <ReviewDiff
                              segments={item.segments}
                              applied={appliedBlocks[index] ?? new Set()}
                              onToggle={blockId => toggleBlock(index, blockId)}
                            />
                          ) : item.card.contentMd.trim() ? (
                            <MarkdownBlock
                              value={item.card.contentMd}
                              itemNameById={new Map()}
                              selectable
                            />
                          ) : (
                            <Text style={styles.meta}>（空正文）</Text>
                          )}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
            <Pressable
              onPress={() => handleAccept(true).catch(() => {})}
              disabled={saving}
              style={[styles.footerButton, styles.footerSecondary, saving && styles.disabled]}>
              <Text style={styles.footerSecondaryText}>全部接受</Text>
            </Pressable>
            <Pressable
              onPress={() => handleAccept(false).catch(() => {})}
              disabled={saving || selectedCount === 0}
              style={[
                styles.footerButton,
                styles.footerPrimary,
                (saving || selectedCount === 0) && styles.disabled,
              ]}>
              <Text style={styles.footerPrimaryText}>
                {selectedCount === 0 ? '选择要采纳的卡片' : `接受选中 ${selectedCount} 张`}
              </Text>
            </Pressable>
          </View>
        </>
      )}

      <ActionSheet
        visible={pickerIndex !== null}
        title="选择分类"
        items={categoryItems}
        onClose={() => setPickerIndex(null)}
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
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  summary: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  group: {
    gap: spacing.sm,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  groupTitle: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  groupCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    marginLeft: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardHeaderMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingRight: spacing.md,
  },
  pressed: {
    opacity: 0.7,
  },
  checkboxHit: {
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.md,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkMark: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 14,
  },
  titleWrap: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  tag: {
    fontSize: fontSize.xs,
    fontWeight: '800',
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  tagNew: {
    color: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  tagUpdate: {
    color: colors.warning,
    backgroundColor: 'rgba(251,191,36,0.16)',
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  categoryMissing: {
    color: colors.danger,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  body: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  equalLine: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  collapsedText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginVertical: spacing.xs,
  },
  diffEmpty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginVertical: spacing.xs,
  },
  blockCheck: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  blockCheckOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  blockMain: {
    flex: 1,
  },
  blockOff: {
    opacity: 0.4,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  footerButton: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerSecondary: {
    backgroundColor: colors.surfaceAlt,
  },
  footerSecondaryText: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  footerPrimary: {
    backgroundColor: colors.accent,
  },
  footerPrimaryText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.5,
  },
});
