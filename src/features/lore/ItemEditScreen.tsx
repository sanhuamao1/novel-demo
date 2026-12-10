import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { RefPicker } from '../../components/RefPicker';
import { SaveIcon } from '../../components/SaveIcon';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import {
  deleteItem,
  ensureDocumentItem,
  getItem,
  saveItem,
} from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import type { Sel } from '../../lib/refs';
import { uniqueRefs } from '../../lib/refs';
import { buildCategoryGeneratePrefill } from '../../lib/categoryPrompt';
import { useAutosave } from '../../hooks/useAutosave';
import { useMarkdownEditor } from '../../hooks/useMarkdownEditor';
import type { ItemEditParams, TabParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

/** Reusable across the lore and chapters stacks; only `ItemEdit` is referenced. */
type ItemEditStackParamList = { ItemEdit: ItemEditParams };
type Nav = NativeStackNavigationProp<ItemEditStackParamList, 'ItemEdit'>;
type Route = RouteProp<ItemEditStackParamList, 'ItemEdit'>;

const AUTOSAVE_DELAY = 1500;

/**
 * Dedicated card editor (opened from the preview's edit action or a "new card"
 * flow). Always in source-editing mode — the read-only preview lives on the
 * separate preview screen. Autosaves with debounce and flushes on leave, blur,
 * and background.
 */
export function ItemEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { itemId, categoryId, isNew } = route.params;

  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);

  const itemRef = useRef<LoreItemRow | null>(null);
  const categoryRef = useRef<CategoryRow | null>(null);
  const titleRef = useRef('');
  /** Last persisted { title, content } — the baseline for "dirty" checks. */
  const savedRef = useRef({ title: '', content: '' });
  /**
   * Immutable snapshot of a freshly created card (title + body as first loaded).
   * Autosave never updates it, so we can tell "never touched" apart from
   * "edited then autosaved" when deciding whether to discard on leave.
   */
  const createdBaselineRef = useRef<{ title: string; content: string } | null>(null);
  const createdRef = useRef(isNew === true);
  const loadedRef = useRef(false);
  const allowLeaveRef = useRef(false);
  const leavingRef = useRef(false);
  const titleInputRef = useRef<TextInputInstance | null>(null);
  const pendingSelRef = useRef<Sel>({ start: 0, end: 0 });

  const {
    content,
    contentRef,
    selectionRef,
    inputRef,
    setContent,
    handleChangeText,
    handleSelectionChange,
    heading,
    unordered,
    ordered,
    insertRefAt,
  } = useMarkdownEditor();

  const save = useCallback(async () => {
    const item = itemRef.current;
    if (!loadedRef.current || !item) {
      return;
    }
    const nextTitle = titleRef.current.trim() || '未命名';
    const body = contentRef.current;
    if (nextTitle === savedRef.current.title && body === savedRef.current.content) {
      return;
    }
    try {
      const db = await getDb();
      await saveItem(db, { id: item.id, title: nextTitle, contentMd: body });
      savedRef.current = { title: nextTitle, content: body };
    } catch (error) {
      console.log('[Moxia] autosave item failed', error);
    }
  }, [contentRef]);

  const autosave = useAutosave({ save, delay: AUTOSAVE_DELAY });

  const applyItem = useCallback(
    (item: LoreItemRow) => {
      itemRef.current = item;
      titleRef.current = item.title;
      savedRef.current = { title: item.title, content: item.content_md };
      setTitle(item.title);
      setContent(item.content_md, {
        start: item.content_md.length,
        end: item.content_md.length,
      });
      if (createdRef.current && !createdBaselineRef.current) {
        createdBaselineRef.current = { title: item.title, content: item.content_md };
      }
    },
    [setContent],
  );

  const load = useCallback(async () => {
    const db = await getDb();
    let item: LoreItemRow | null = null;
    let catId = categoryId ?? null;

    if (itemId) {
      item = await getItem(db, itemId);
      if (item) {
        catId = item.category_id;
      }
    }
    if (!catId) {
      loadedRef.current = true;
      setLoading(false);
      return;
    }
    const cat = await getCategory(db, catId);
    if (!cat) {
      loadedRef.current = true;
      setLoading(false);
      return;
    }
    categoryRef.current = cat;
    setCategory(cat);

    if (!item && cat.view === 'document') {
      item = await ensureDocumentItem(db, cat);
      // A document card ensured on demand should persist even if untouched.
      createdRef.current = false;
    }
    if (!item) {
      loadedRef.current = true;
      setLoading(false);
      return;
    }

    applyItem(item);
    loadedRef.current = true;
    setLoading(false);
  }, [itemId, categoryId, applyItem]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load item failed', error);
      setLoading(false);
    });
  }, [load]);

  // A freshly created card should land with the cursor in the title field.
  useEffect(() => {
    if (loading || isNew !== true || !itemRef.current) {
      return;
    }
    const raf = requestAnimationFrame(() => {
      titleInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [loading, isNew]);

  /**
   * True only when this is a freshly created card that the writer has never
   * touched — compared against the immutable creation baseline, not the last
   * autosave, so editing (and an already-fired autosave) never triggers a
   * discard on leave.
   */
  const isUntouchedNewCard = useCallback(() => {
    if (!createdRef.current) {
      return false;
    }
    const baseline = createdBaselineRef.current;
    if (!baseline) {
      return false;
    }
    return (
      titleRef.current.trim() === baseline.title && contentRef.current === baseline.content
    );
  }, []);

  /**
   * Runs once when the screen is being left: flush pending edits, or — for a
   * freshly created card that was never touched — delete the empty row so it
   * does not linger in the list.
   */
  const handleLeave = useCallback(async () => {
    autosave.cancel();
    await autosave.flush();
    const item = itemRef.current;
    if (!item) {
      return;
    }
    if (isUntouchedNewCard()) {
      try {
        const db = await getDb();
        await deleteItem(db, item.id);
      } catch (error) {
        console.log('[Moxia] discard empty item failed', error);
      }
    }
  }, [autosave.cancel, autosave.flush, isUntouchedNewCard]);

  /** Explicit save from the header: persist immediately, then leave. */
  const handleSaveAndExit = useCallback(() => {
    autosave.cancel();
    // An explicit save always keeps the card, even if untouched (no line typed).
    createdRef.current = false;
    autosave.flush().finally(() => {
      navigation.goBack();
    });
  }, [autosave.cancel, autosave.flush, navigation]);

  /** Jump to the AI Tab with a category generation prompt pre-filled. */
  const handleOpenAi = useCallback(() => {
    autosave.cancel();
    autosave.flush().finally(() => {
      const cat = categoryRef.current;
      if (!cat?.id) {
        navigation
          .getParent<BottomTabNavigationProp<TabParamList>>()
          ?.navigate('Ai', {});
        return;
      }
      const target: NonNullable<TabParamList['Ai']> = {
        prefill: buildCategoryGeneratePrefill(cat, 'edit'),
        ...(cat.view === 'document' ? {} : { itemId: itemRef.current?.id }),
      };
      navigation
        .getParent<BottomTabNavigationProp<TabParamList>>()
        ?.navigate('Ai', target);
    });
  }, [autosave.cancel, autosave.flush, navigation]);

  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', event => {
      if (allowLeaveRef.current) {
        return;
      }
      event.preventDefault();
      if (leavingRef.current) {
        return;
      }
      leavingRef.current = true;
      handleLeave()
        .catch(error => console.log('[Moxia] leave item failed', error))
        .finally(() => {
          allowLeaveRef.current = true;
          navigation.dispatch(event.data.action);
        });
    });
    return sub;
  }, [navigation, handleLeave]);

  const handleChangeTitle = useCallback(
    (value: string) => {
      titleRef.current = value;
      setTitle(value);
      autosave.schedule();
    },
    [autosave.schedule],
  );

  const handleChangeContent = useCallback(
    (value: string) => {
      handleChangeText(value);
      autosave.schedule();
    },
    [handleChangeText, autosave.schedule],
  );

  const handleHeading = useCallback(
    (level: 2 | 3) => {
      heading(level);
      autosave.schedule();
    },
    [heading, autosave.schedule],
  );

  const handleUnordered = useCallback(() => {
    unordered();
    autosave.schedule();
  }, [unordered, autosave.schedule]);

  const handleOrdered = useCallback(() => {
    ordered();
    autosave.schedule();
  }, [ordered, autosave.schedule]);

  const handleOpenPicker = useCallback(() => {
    pendingSelRef.current = selectionRef.current;
    setPickerOpen(true);
  }, [selectionRef]);

  const handleSelectRef = useCallback(
    (selected: { id: string; title: string }) => {
      insertRefAt(pendingSelRef.current, selected.id, selected.title);
      autosave.schedule();
    },
    [insertRefAt, autosave.schedule],
  );

  /** Refs already used in the body, shown as quick-insert chips above the bar. */
  const bodyRefs = useMemo(() => uniqueRefs(content), [content]);

  const handleInsertRef = useCallback(
    (ref: { kind: 'card' | 'template'; id: string; name: string }) => {
      insertRefAt(selectionRef.current, ref.id, ref.name, ref.kind);
      autosave.schedule();
    },
    [insertRefAt, autosave.schedule, selectionRef],
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!itemRef.current) {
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
        <TextInput
          ref={titleInputRef}
          style={styles.headerTitle}
          value={title}
          onChangeText={handleChangeTitle}
          placeholder={category?.name || '卡片名称'}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          numberOfLines={1}
          autoCorrect={false}
        />
        <Pressable
          onPress={handleOpenAi}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="用 AI 生成"
          style={({ pressed }) => [styles.aiButton, pressed && styles.buttonPressed]}>
          <Text style={styles.aiText}>AI</Text>
        </Pressable>
        <Pressable
          onPress={handleSaveAndExit}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存并返回"
          style={({ pressed }) => [styles.saveButton, pressed && styles.buttonPressed]}>
          <SaveIcon color={colors.accent} size={22} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={[styles.editorArea, { paddingBottom: insets.bottom }]}
        behavior="padding">
        <TextInput
          ref={inputRef}
          style={styles.editor}
          value={content}
          onChangeText={handleChangeContent}
          onSelectionChange={handleSelectionChange}
          onBlur={() => void autosave.flush()}
          placeholder="写下这张卡片的内容…"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          multiline
          textAlignVertical="top"
          scrollEnabled
        />
        <MarkdownToolbar
          onHeading={handleHeading}
          onUnordered={handleUnordered}
          onOrdered={handleOrdered}
          onRef={handleOpenPicker}
          refs={bodyRefs}
          onInsertRef={handleInsertRef}
        />
      </KeyboardAvoidingView>

      <RefPicker
        visible={pickerOpen}
        bookId={itemRef.current.book_id}
        onSelect={handleSelectRef}
        onClose={() => setPickerOpen(false)}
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
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
    paddingVertical: 0,
  },
  saveButton: {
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
  editor: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 26,
  },
  editorArea: {
    flex: 1,
  },
});
