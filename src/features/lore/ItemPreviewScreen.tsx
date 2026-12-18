import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { CardRail, type RailItem } from '../../components/CardRail';
import { EditIcon } from '../../components/EditorModeIcon';
import { MarkdownView } from '../../components/MarkdownView';
import { RefPopover } from '../../components/RefPopover';
import { RelationReadonly } from '../../components/RelationReadonly';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import {
  createItem,
  getItem,
  listByCategory,
} from '../../db/repos/items';
import { listMentionsForSource } from '../../db/repos/mentions';
import { getRelationsText } from '../../db/repos/relations';
import type { CategoryRow, ContentMentionRow, LoreItemRow } from '../../db/types';
import { activeMentions, type MentionSelection } from '../../lib/mentions';
import { relationsOfItem } from '../../lib/relations';
import { buildCategoryGeneratePrefill } from '../../lib/categoryPrompt';
import type { ItemEditParams, ItemPreviewParams, TabParamList } from '../../nav/types';
import { SettingsIcon } from '../../nav/TabIcons';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

/** Shared across the lore and chapters stacks. */
type PreviewStackParamList = {
  ItemPreview: ItemPreviewParams;
  ItemEdit: ItemEditParams;
  CategoryEdit: { categoryId?: string; mode?: 'card' | 'document' };
};
type Nav = NativeStackNavigationProp<PreviewStackParamList>;
type Route = RouteProp<PreviewStackParamList, 'ItemPreview'>;

type PopoverState = {
  id: string;
  name: string;
  content: string;
  mentions: MentionSelection[];
};

/**
 * Read-only card preview. Card-type categories show a fixed left rail listing
 * every card for quick in-place switching; document-type categories show just
 * the document. Editing opens the dedicated `ItemEdit` screen, and returning
 * reloads the current card so edits show up immediately.
 */
export function ItemPreviewScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();

  const [activeId, setActiveId] = useState(route.params.itemId);
  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [item, setItem] = useState<LoreItemRow | null>(null);
  const [content, setContent] = useState('');
  const [siblings, setSiblings] = useState<RailItem[]>([]);
  const [relationText, setRelationText] = useState('');
  const [mentionRows, setMentionRows] = useState<ContentMentionRow[]>([]);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [loading, setLoading] = useState(true);
  /** False until the very first load resolves — gates the full-screen spinner. */
  const [firstLoadDone, setFirstLoadDone] = useState(false);

  // Follow a fresh route target (e.g. a pushed preview of another card).
  useEffect(() => {
    setActiveId(route.params.itemId);
  }, [route.params.itemId]);

  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  /** Category-level data cached across sibling switches. */
  const metaRef = useRef<{
    categoryId: string;
    siblings: RailItem[];
    relationText: string;
  } | null>(null);
  const firstFocusRef = useRef(true);

  const loadCard = useCallback(async (targetId: string, forceMeta: boolean) => {
    // Only the first load blanks the whole screen; subsequent switches keep the
    // header + rail mounted and swap just the content column.
    setLoading(true);
    try {
      const db = await getDb();
      const target = await getItem(db, targetId);
      if (!target) {
        metaRef.current = null;
        setItem(null);
        setSiblings([]);
        setContent('');
        setMentionRows([]);
        return;
      }
      const cat = await getCategory(db, target.category_id);
      if (!cat) {
        metaRef.current = null;
        setItem(null);
        setSiblings([]);
        setContent('');
        setMentionRows([]);
        return;
      }
      const sameCategory = !forceMeta && metaRef.current?.categoryId === cat.id;
      const needsSiblings = !sameCategory && cat.view === 'card';
      const needsRelations = !sameCategory && cat.enable_relation === 1;

      setCategory(cat);
      setItem(target);
      setContent(target.content_md);

      // Item content + mentions + category meta are independent reads; run them
      // together and skip category meta when switching within the same category.
      const [mentions, siblingRows, relation] = await Promise.all([
        listMentionsForSource(db, 'lore_item', target.id),
        needsSiblings ? listByCategory(db, cat.id) : Promise.resolve(null),
        needsRelations ? getRelationsText(db, cat.id) : Promise.resolve(null),
      ]);
      setMentionRows(mentions);

      let nextSiblings = sameCategory
        ? metaRef.current?.siblings ?? []
        : cat.view === 'card'
          ? []
          : [];
      let nextRelationText = sameCategory ? metaRef.current?.relationText ?? '' : '';
      if (siblingRows) {
        nextSiblings = siblingRows.map(row => ({ id: row.id, title: row.title }));
      }
      if (relation !== null) {
        nextRelationText = relation;
      }
      if (!sameCategory) {
        setSiblings(nextSiblings);
        setRelationText(nextRelationText);
      }
      metaRef.current = {
        categoryId: cat.id,
        siblings: nextSiblings,
        relationText: nextRelationText,
      };
    } finally {
      setLoading(false);
      setFirstLoadDone(true);
    }
  }, []);

  const loadCardRef = useRef(loadCard);
  loadCardRef.current = loadCard;

  useEffect(() => {
    loadCard(activeId, false).catch(error => {
      console.log('[Moxia] load preview failed', error);
    });
  }, [activeId, loadCard]);

  // On (re)focus refresh card + category meta so edits show up immediately.
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      loadCardRef.current(activeIdRef.current, true).catch(error => {
        console.log('[Moxia] load preview failed', error);
      });
    }, []),
  );

  const relations = useMemo(
    () => relationsOfItem(relationText, item?.id ?? ''),
    [relationText, item?.id],
  );

  const handleOpenRelation = useCallback(
    (otherId: string) => {
      if (!otherId) {
        return;
      }
      navigation.push('ItemPreview', { itemId: otherId, categoryId: category?.id });
    },
    [category?.id, navigation],
  );

  const handleRefPress = useCallback(async (id: string) => {
    const db = await getDb();
    const target = await getItem(db, id);
    if (!target) {
      return;
    }
    const rows = await listMentionsForSource(db, 'lore_item', target.id);
    const mentions = activeMentions(target.content_md, rows).map(mention => ({
      text: mention.text,
      targetId: mention.targetId,
    }));
    setPopover({
      id: target.id,
      name: target.title,
      content: target.content_md,
      mentions,
    });
  }, []);

  const previewMentions = useMemo<MentionSelection[]>(
    () =>
      activeMentions(content, mentionRows).map(mention => ({
        text: mention.text,
        targetId: mention.targetId,
      })),
    [content, mentionRows],
  );

  const handleOpenItem = useCallback(() => {
    const current = popover;
    setPopover(null);
    if (current) {
      navigation.push('ItemPreview', { itemId: current.id });
    }
  }, [popover, navigation]);

  const handleEdit = useCallback(() => {
    if (!item || loading) {
      return;
    }
    navigation.navigate('ItemEdit', { itemId: item.id, categoryId: category?.id });
  }, [item, loading, category?.id, navigation]);

  const handleAddCard = useCallback(async () => {
    if (!category) {
      return;
    }
    try {
      const db = await getDb();
      const created = await createItem(db, {
        bookId: category.book_id ?? '',
        categoryId: category.id,
        content: '',
      });
      navigation.navigate('ItemEdit', {
        itemId: created.id,
        categoryId: category.id,
        isNew: true,
      });
    } catch (error) {
      console.log('[Moxia] add card failed', error);
    }
  }, [category, navigation]);

  const handleOpenAi = useCallback(() => {
    // Pre-fill a card-gen prompt naming this category + its skeleton, and tag the
    // card currently on screen (deduped in the AI tab) as an `@` association.
    const cat = category;
    const target: NonNullable<TabParamList['Ai']> = {
      prefill: cat ? buildCategoryGeneratePrefill(cat, 'edit') : undefined,
      itemId: item?.id,
    };
    navigation.getParent<BottomTabNavigationProp<TabParamList>>()?.navigate('Ai', target);
  }, [category, item?.id, navigation]);

  const railMaxWidth = useMemo(
    () => Math.round(screenWidth * 0.4),
    [screenWidth],
  );

  const isCardList = category?.view === 'card';

  if (!firstLoadDone) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!item) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.missing}>卡片不存在或已删除。</Text>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Text style={styles.headerAction}>返回</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        {isCardList ? (
          <View style={styles.headerSpacer} />
        ) : (
          <Text style={styles.headerTitle} numberOfLines={1}>
            {item.title}
          </Text>
        )}
        {route.params.docSettings && category ? (
          <Pressable
            onPress={() =>
              navigation.navigate('CategoryEdit', { categoryId: category.id })
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="文档设置"
            style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]}>
            <SettingsIcon color={colors.text} size={20} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={handleEdit}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="编辑"
          style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]}>
          <EditIcon color={colors.text} size={20} />
        </Pressable>
        <Pressable
          onPress={handleOpenAi}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="用 AI 生成"
          style={({ pressed }) => [styles.aiButton, pressed && styles.buttonPressed]}>
          <Text style={styles.aiText}>AI</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        {isCardList ? (
          <CardRail
            items={siblings}
            activeId={activeId}
            maxWidth={railMaxWidth}
            onSelect={setActiveId}
            onAdd={handleAddCard}
          />
        ) : null}

        <View style={styles.contentColumn}>
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          ) : (
            <>
              <RelationReadonly relations={relations} onOpen={handleOpenRelation} />
              <MarkdownView
                value={content}
                mentions={previewMentions}
                onRefPress={handleRefPress}
                style={styles.preview}
              />
            </>
          )}
        </View>
      </View>

      <RefPopover
        visible={popover !== null}
        name={popover?.name ?? ''}
        content={popover?.content ?? ''}
        mentions={popover?.mentions}
        onRefPress={handleRefPress}
        onOpenItem={handleOpenItem}
        onClose={() => setPopover(null)}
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
    gap: spacing.md,
  },
  missing: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  headerSpacer: {
    flex: 1,
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  iconButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  aiText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  buttonPressed: {
    opacity: 0.6,
  },
  headerAction: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  body: {
    flex: 1,
    flexDirection: 'row',
  },
  contentColumn: {
    flex: 1,
  },
  preview: {
    flex: 1,
  },
});
