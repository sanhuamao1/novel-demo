import { useCallback, useEffect, useMemo, useState } from 'react';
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
  listItemTitles,
  prefillTemplateForCategory,
} from '../../db/repos/items';
import { getRelationsText } from '../../db/repos/relations';
import { listAllScenes } from '../../db/repos/scenes';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { relationsOfItem } from '../../lib/relations';
import type { ItemEditParams, ItemPreviewParams, TabParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

/** Shared across the lore and chapters stacks. */
type PreviewStackParamList = { ItemPreview: ItemPreviewParams; ItemEdit: ItemEditParams };
type Nav = NativeStackNavigationProp<PreviewStackParamList>;
type Route = RouteProp<PreviewStackParamList, 'ItemPreview'>;

type PopoverState = { id: string; name: string; content: string };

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
  const [nameById, setNameById] = useState<Map<string, string>>(() => new Map());
  const [relationText, setRelationText] = useState('');
  const [categoryItemIdByTitle, setCategoryItemIdByTitle] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [loading, setLoading] = useState(true);
  /** False until the very first load resolves — gates the full-screen spinner. */
  const [firstLoadDone, setFirstLoadDone] = useState(false);

  // Follow a fresh route target (e.g. a pushed preview of another card).
  useEffect(() => {
    setActiveId(route.params.itemId);
  }, [route.params.itemId]);

  const load = useCallback(async () => {
    // Only the first load blanks the whole screen; subsequent switches keep the
    // header + rail mounted and swap just the content column.
    setLoading(true);
    try {
      const db = await getDb();
      const target = await getItem(db, activeId);
      if (!target) {
        setItem(null);
        setSiblings([]);
        setContent('');
        return;
      }
      const cat = await getCategory(db, target.category_id);
      if (!cat) {
        setItem(null);
        setSiblings([]);
        setContent('');
        return;
      }
      setCategory(cat);
      setItem(target);
      setContent(target.content_md);

      const titles = await listItemTitles(db, target.book_id);
      setNameById(new Map(titles.map(row => [row.id, row.title])));

      if (cat.view === 'card') {
        const rows = await listByCategory(db, cat.id);
        setSiblings(rows.map(row => ({ id: row.id, title: row.title })));
      } else {
        setSiblings([]);
      }

      if (cat.enable_relation === 1) {
        setRelationText(await getRelationsText(db, cat.id));
        const catItems = await listByCategory(db, cat.id);
        setCategoryItemIdByTitle(new Map(catItems.map(row => [row.title, row.id])));
      } else {
        setRelationText('');
        setCategoryItemIdByTitle(new Map());
      }
    } finally {
      setLoading(false);
      setFirstLoadDone(true);
    }
  }, [activeId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => {
        console.log('[Moxia] load preview failed', error);
      });
    }, [load]),
  );

  const relations = useMemo(
    () => relationsOfItem(relationText, item?.title ?? ''),
    [relationText, item?.title],
  );

  const handleOpenRelation = useCallback(
    (other: string) => {
      const targetId = categoryItemIdByTitle.get(other);
      if (!targetId) {
        return;
      }
      navigation.push('ItemPreview', { itemId: targetId, categoryId: category?.id });
    },
    [categoryItemIdByTitle, category?.id, navigation],
  );

  const handleRefPress = useCallback(async (id: string) => {
    const db = await getDb();
    const target = await getItem(db, id);
    if (!target) {
      return;
    }
    setPopover({ id: target.id, name: target.title, content: target.content_md });
  }, []);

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
      const skeleton = await prefillTemplateForCategory(db, category.id);
      const created = await createItem(db, {
        bookId: category.book_id ?? '',
        categoryId: category.id,
        content: skeleton,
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
    const cat = category;
    if (!cat) {
      navigation.getParent<BottomTabNavigationProp<TabParamList>>()?.navigate('Ai');
      return;
    }
    const boundSceneId = cat.card_gen_scene_id;
    if (!boundSceneId) {
      navigation.getParent<BottomTabNavigationProp<TabParamList>>()?.navigate('Ai');
      return;
    }
    getDb()
      .then(db => listAllScenes(db, cat.book_id ?? ''))
      .then(scenes => {
        const generator =
          scenes.find(scene => scene.id === boundSceneId && scene.role === 'card') ?? null;
        navigation
          .getParent<BottomTabNavigationProp<TabParamList>>()
          ?.navigate('Ai', generator ? { sceneId: generator.id } : undefined);
      })
      .catch(error => console.log('[Moxia] resolve generator scene failed', error));
  }, [category, navigation]);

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
        <View style={styles.headerSpacer} />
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
                itemNameById={nameById}
                onRefPress={handleRefPress}
                style={styles.preview}
                contentPaddingBottom={insets.bottom}
              />
            </>
          )}
        </View>
      </View>

      <RefPopover
        visible={popover !== null}
        name={popover?.name ?? ''}
        content={popover?.content ?? ''}
        itemNameById={nameById}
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
