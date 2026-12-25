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
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EditIcon } from '../../components/EditorModeIcon';
import { MarkdownBlock, MarkdownView } from '../../components/MarkdownView';
import { ScrollView } from 'react-native';
import { NarrativeLineContent, EventCardContent } from '../outline/NarrativeCardContent';
import { RefPopover } from '../../components/RefPopover';
import { RelationEditor } from '../../components/RelationEditor';
import { RelationList } from '../../components/RelationList';
import { VolumeEvents } from '../../components/VolumeEvents';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import {
  createItem,
  getItem,
  listByCategory,
} from '../../db/repos/items';
import { listMentionsForSource } from '../../db/repos/mentions';
import {
  deleteRelation,
  listRelationsByItem,
} from '../../db/repos/relations';
import type {
  CategoryRow,
  ContentMentionRow,
  LoreItemRow,
  LoreRelationWithPosition,
} from '../../db/types';
import { activeMentions, type MentionSelection } from '../../lib/mentions';
import { CATEGORY } from '../../lib/keys';
import { buildCategoryGeneratePrefill } from '../../ai';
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
  const toast = useToast();

  const [activeId, setActiveId] = useState(route.params.itemId);
  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [item, setItem] = useState<LoreItemRow | null>(null);
  const [content, setContent] = useState('');
  const [siblings, setSiblings] = useState<RailItem[]>([]);
  const [relations, setRelations] = useState<LoreRelationWithPosition[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRelation, setEditingRelation] =
    useState<LoreRelationWithPosition | null>(null);
  const [deletingRelation, setDeletingRelation] =
    useState<LoreRelationWithPosition | null>(null);
  const [mentionRows, setMentionRows] = useState<ContentMentionRow[]>([]);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestRef = useRef(0);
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
  } | null>(null);
  const firstFocusRef = useRef(true);

  const loadCard = useCallback(async (targetId: string, forceMeta: boolean) => {
    // Only the first load blanks the whole screen; subsequent switches keep the
    // header + rail mounted and swap just the content column.
    setLoading(true);
    setLoadError(null);
    const request = ++requestRef.current;
    try {
      const db = await getDb();
      const target = await getItem(db, targetId);
      if (request !== requestRef.current) return;
      if (!target) {
        metaRef.current = null;
        setItem(null);
        setSiblings([]);
        setContent('');
        setRelations([]);
        setMentionRows([]);
        return;
      }
      const cat = await getCategory(db, target.category_id);
      if (request !== requestRef.current) return;
      if (!cat) {
        metaRef.current = null;
        setItem(null);
        setSiblings([]);
        setContent('');
        setRelations([]);
        setMentionRows([]);
        return;
      }
      const sameCategory = !forceMeta && metaRef.current?.categoryId === cat.id;
      const needsSiblings = !sameCategory && cat.view === 'card';

      setCategory(cat);
      setItem(target);
      setContent(target.content_md);

      // Item content + mentions + relations + category meta are independent reads.
      const [mentions, siblingRows, relationRows] = await Promise.all([
        listMentionsForSource(db, 'lore_item', target.id),
        needsSiblings ? listByCategory(db, cat.id) : Promise.resolve(null),
        listRelationsByItem(db, target.id),
      ]);
      if (request !== requestRef.current) return;
      setMentionRows(mentions);
      setRelations(relationRows);

      let nextSiblings = sameCategory
        ? metaRef.current?.siblings ?? []
        : cat.view === 'card'
          ? []
          : [];
      if (siblingRows) {
        nextSiblings = siblingRows.map(row => ({ id: row.id, title: row.title }));
      }
      if (!sameCategory) {
        setSiblings(nextSiblings);
      }
      metaRef.current = {
        categoryId: cat.id,
        siblings: nextSiblings,
      };
    } catch (error) {
      if (request === requestRef.current) {
        setLoadError(error instanceof Error ? error.message : '卡片加载失败。');
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
        setFirstLoadDone(true);
      }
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

  const handleOpenRelation = useCallback(
    (otherId: string) => {
      if (!otherId) {
        return;
      }
      navigation.push('ItemPreview', { itemId: otherId });
    },
    [navigation],
  );

  const reloadRelations = useCallback(() => {
    loadCardRef.current(activeIdRef.current, true).catch(error => {
      console.log('[Moxia] reload preview failed', error);
    });
  }, []);

  const handleConfirmDeleteRelation = useCallback(async () => {
    const target = deletingRelation;
    if (!target) {
      return;
    }
    try {
      const db = await getDb();
      await deleteRelation(db, target.id);
      setDeletingRelation(null);
      const next = await listRelationsByItem(db, activeIdRef.current);
      setRelations(next);
    } catch (error) {
      console.log('[Moxia] delete relation failed', error);
      toast.error('删除关联失败。');
      setDeletingRelation(null);
    }
  }, [deletingRelation, toast]);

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
  const isNarrative = category?.placement === 'narrative';
  const isEvent = category?.key === CATEGORY.event;
  const isVolume = category?.key === CATEGORY.outline_volume;
  const structured = isNarrative || isEvent || isVolume;
  const openChapter = (chapterId: string) => {
    navigation.getParent<BottomTabNavigationProp<Omit<TabParamList, 'Chapters'> & {
      Chapters: { screen: 'ChapterEditor'; params: { chapterId: string } };
    }>>()?.navigate('Chapters', { screen: 'ChapterEditor', params: { chapterId } });
  };
  const openCard = (itemId: string) => navigation.push('ItemPreview', { itemId });
  const planning = <>
    <RelationList relations={relations} onOpenItem={handleOpenRelation}
      onAdd={() => { setEditingRelation(null); setEditorOpen(true); }}
      onEdit={relation => { setEditingRelation(relation); setEditorOpen(true); }}
      onDelete={setDeletingRelation} />
    <MarkdownBlock value={content} mentions={previewMentions} onRefPress={handleRefPress} />
  </>;
  const deletingOtherTitle = deletingRelation
    ? deletingRelation.position === 'source'
      ? deletingRelation.target_title
      : deletingRelation.source_title
    : '';

  if (!firstLoadDone) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (loadError) {
    return <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
      <Text style={styles.missing}>{loadError}</Text>
      <Pressable onPress={() => { loadCard(activeId, true); }} accessibilityRole="button">
        <Text style={styles.headerAction}>重试</Text>
      </Pressable>
      <Pressable onPress={() => navigation.goBack()}><Text style={styles.headerAction}>返回</Text></Pressable>
    </View>;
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
        {isCardList && !structured ? (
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
        {isCardList && !structured ? (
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
          ) : isNarrative ? (
            <NarrativeLineContent key={item.id} id={item.id} bookId={item.book_id} categoryName={category?.name ?? '叙事线'}
              planning={planning} onOpen={openCard} />
          ) : isEvent ? (
            <EventCardContent key={item.id} id={item.id} body={planning} onOpen={openCard} onChapter={openChapter} />
          ) : isVolume ? (
            <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl }}>
              {planning}
              <VolumeEvents key={item.id} volumeId={item.id} onOpenEvent={openCard} onOpenChapter={openChapter} />
            </ScrollView>
          ) : (
            <>
              <RelationList
                relations={relations}
                onOpenItem={handleOpenRelation}
                onAdd={() => {
                  setEditingRelation(null);
                  setEditorOpen(true);
                }}
                onEdit={relation => {
                  setEditingRelation(relation);
                  setEditorOpen(true);
                }}
                onDelete={setDeletingRelation}
              />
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

      <RelationEditor
        visible={editorOpen}
        bookId={item.book_id}
        currentItemId={item.id}
        currentItemTitle={item.title}
        relation={editingRelation}
        onClose={() => {
          setEditorOpen(false);
          setEditingRelation(null);
        }}
        onSaved={reloadRelations}
      />

      <ConfirmDialog
        visible={deletingRelation !== null}
        title={`删除与「${deletingOtherTitle}」的关联？`}
        message="只删除这条关联记录，关联两端的卡片都会保留。"
        confirmLabel="删除"
        destructive
        onConfirm={() => {
          handleConfirmDeleteRelation().catch(error =>
            console.log('[Moxia] confirm delete relation failed', error),
          );
        }}
        onCancel={() => setDeletingRelation(null)}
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
