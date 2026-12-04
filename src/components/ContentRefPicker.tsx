import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDb } from '../db/db';
import {
  listContentRefCandidates,
  refKey,
  type CardCandidate,
  type ChapterCandidate,
  type ContentRef,
  type TemplateCandidate,
} from '../lib/contentRefs';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type TabKey = 'lore' | 'template' | 'outline' | 'chapter';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'lore', label: '设定' },
  { key: 'template', label: '模板' },
  { key: 'outline', label: '大纲' },
  { key: 'chapter', label: '章节' },
];

type Props = {
  visible: boolean;
  bookId: string;
  value: ContentRef[];
  onClose: () => void;
  onChange: (refs: ContentRef[]) => void;
};

/** Small pill showing a card's owning category (used in the merged 文档 group). */
type Item = { ref: ContentRef; title: string; meta: string; tag?: string };
type Group = { key: string; title: string | null; items: Item[] };

/** Synthetic group that folds every single-document category into one place. */
const DOCS_GROUP_KEY = '__docs__';

/**
 * Association picker: a left tab rail (设定 / 模板 / 大纲 / 章节) with a two-column
 * grid on the right. 设定 and 大纲 are grouped by category (small title above each
 * group); cards themselves don't repeat their category. Exception: single-document
 * cards (作品 / 世界观 …) are folded into one「文档」group, and each of those cards
 * carries a small tag with its owning category name. 模板 and 章节 are flat.
 * "本章" is a runtime ref and is not listed here.
 */
export function ContentRefPicker({ visible, bookId, value, onClose, onChange }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // Fixed panel height so switching tabs never resizes the sheet.
  const listHeight = Math.min(Math.round(height * 0.5), 420);
  const [cards, setCards] = useState<CardCandidate[]>([]);
  const [templates, setTemplates] = useState<TemplateCandidate[]>([]);
  const [chapters, setChapters] = useState<ChapterCandidate[]>([]);
  const [selected, setSelected] = useState<ContentRef[]>(value);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<TabKey>('lore');

  useEffect(() => {
    if (!visible) {
      return;
    }
    setSelected(value);
    setTab('lore');
    setLoading(true);
    getDb()
      .then(db => listContentRefCandidates(db, bookId))
      .then(result => {
        setCards(result.cards);
        setTemplates(result.templates);
        setChapters(result.chapters);
      })
      .catch(error => console.log('[Moxia] load content candidates failed', error))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, bookId]);

  const selectedKeys = useMemo(() => new Set(selected.map(refKey)), [selected]);

  const toggle = useCallback((ref: ContentRef) => {
    setSelected(current => {
      const key = refKey(ref);
      if (current.some(existing => refKey(existing) === key)) {
        return current.filter(existing => refKey(existing) !== key);
      }
      return [...current, ref];
    });
  }, []);

  const finish = useCallback(() => {
    onChange(selected);
    onClose();
  }, [selected, onChange, onClose]);

  const groups: Group[] = useMemo(() => {
    if (tab === 'lore' || tab === 'outline') {
      // SQL orders cards by category then card, so first-seen order is the
      // category order; each category becomes a group with a small title.
      // Single-document categories (作品 / 世界观 …) merge into one「文档」group
      // placed where the first document category appears; those cards carry a
      // tag with their owning category name (since the group no longer implies it).
      const byCategory = new Map<string, Group>();
      const order: string[] = [];
      const docItems: Item[] = [];
      let docsPlaced = false;
      const pushGroup = (group: Group) => {
        order.push(group.key);
        byCategory.set(group.key, group);
      };
      for (const card of cards.filter(item => item.placement === tab)) {
        // Only the 设定 tab folds single documents together; 大纲 keeps its
        // own per-category grouping (总纲 stays its own group).
        if (tab === 'lore' && card.view === 'document') {
          if (!docsPlaced) {
            pushGroup({ key: DOCS_GROUP_KEY, title: '文档', items: docItems });
            docsPlaced = true;
          }
          docItems.push({
            ref: { kind: 'card', id: card.id },
            title: card.title,
            meta: '',
            tag: card.categoryName,
          });
          continue;
        }
        let group = byCategory.get(card.categoryId);
        if (!group) {
          group = { key: card.categoryId, title: card.categoryName, items: [] };
          pushGroup(group);
        }
        group.items.push({
          ref: { kind: 'card', id: card.id },
          title: card.title,
          meta: '',
        });
      }
      // Document cards must appear even if no document category had been reached
      // before (e.g. it sorts last) — push the docs group now in that case.
      if (docsPlaced === false && docItems.length > 0) {
        pushGroup({ key: DOCS_GROUP_KEY, title: '文档', items: docItems });
      }
      return order.map(id => byCategory.get(id)!).filter(group => group.items.length > 0);
    }
    if (tab === 'template') {
      return [
        {
          key: 'template',
          title: null,
          items: templates.map(template => ({
            ref: { kind: 'template', id: template.id },
            title: template.name,
            meta: '',
          })),
        },
      ];
    }
    return [
      {
        key: 'chapter',
        title: null,
        items: chapters.map(chapter => ({
          ref: { kind: 'chapter', id: chapter.id },
          title: chapter.title,
          meta: '章节',
        })),
      },
    ];
  }, [tab, cards, templates, chapters]);

  const selectedCounts = useMemo(() => {
    const count = (predicate: (ref: ContentRef) => boolean) => selected.filter(predicate).length;
    const cardPlacement = new Map(cards.map(card => [card.id, card.placement]));
    return {
      lore: count(ref => ref.kind === 'card' && cardPlacement.get(ref.id) === 'lore'),
      outline: count(ref => ref.kind === 'card' && cardPlacement.get(ref.id) === 'outline'),
      template: count(ref => ref.kind === 'template'),
      chapter: count(ref => ref.kind === 'chapter' && ref.id !== 'current'),
    } as Record<TabKey, number>;
  }, [selected, cards]);

  const isEmpty = groups.every(group => group.items.length === 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}
          onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>关联内容</Text>
            <View style={styles.headerRight}>
              <Text style={styles.count}>已选 {selected.length}</Text>
              <Pressable onPress={finish} hitSlop={10}>
                <Text style={styles.done}>完成</Text>
              </Pressable>
            </View>
          </View>

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : (
            <View style={styles.body}>
              <View style={styles.rail}>
                {TABS.map(item => {
                  const active = item.key === tab;
                  const badge = selectedCounts[item.key];
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setTab(item.key)}
                      style={[styles.tab, active && styles.tabActive]}>
                      <Text style={[styles.tabText, active && styles.tabTextActive]}>
                        {item.label}
                      </Text>
                      {badge > 0 ? (
                        <Text style={[styles.tabBadge, active && styles.tabBadgeActive]}>
                          {badge}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              <ScrollView
                style={[styles.panel, { height: listHeight }]}
                keyboardShouldPersistTaps="handled">
                {isEmpty ? (
                  <Text style={styles.empty}>这里还没有可关联的内容</Text>
                ) : (
                  groups.map(group => (
                    <View key={group.key} style={styles.group}>
                      {group.title ? (
                        <Text style={styles.groupTitle}>{group.title}</Text>
                      ) : null}
                      <View style={styles.grid}>
                        {group.items.map(item => {
                          const checked = selectedKeys.has(refKey(item.ref));
                          return (
                            <Pressable
                              key={refKey(item.ref)}
                              onPress={() => toggle(item.ref)}
                              style={[styles.cell, checked && styles.cellChecked]}>
                              <View style={styles.cellMain}>
                                <Text style={styles.cellTitle} numberOfLines={1}>
                                  {item.title}
                                </Text>
                                {item.tag ? (
                                  <View style={styles.cellTag}>
                                    <Text style={styles.cellTagText} numberOfLines={1}>
                                      {item.tag}
                                    </Text>
                                  </View>
                                ) : null}
                                {item.meta ? (
                                  <Text style={styles.cellMeta} numberOfLines={1}>
                                    {item.meta}
                                  </Text>
                                ) : null}
                              </View>
                              <View style={[styles.check, checked && styles.checkOn]}>
                                {checked ? <Text style={styles.checkMark}>✓</Text> : null}
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.sm,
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
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  count: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  done: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  center: {
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  body: {
    flexDirection: 'row',
    gap: spacing.md,
    maxHeight: '100%',
  },
  rail: {
    width: 76,
    gap: spacing.xs,
    paddingBottom: spacing.md,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  tabActive: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.accent,
  },
  tabBadge: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  tabBadgeActive: {
    color: colors.accent,
  },
  panel: {
    flex: 1,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    paddingVertical: spacing.md,
  },
  group: {
    marginBottom: spacing.md,
  },
  groupTitle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cell: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '48%',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cellChecked: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  cellMain: {
    flex: 1,
  },
  cellTitle: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  cellTag: {
    alignSelf: 'flex-start',
    marginTop: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(56,189,248,0.16)',
    maxWidth: '100%',
  },
  cellTagText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  cellMeta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  check: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkMark: {
    color: colors.onAccent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
});
