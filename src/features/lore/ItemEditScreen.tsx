import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AppStateStatus,
} from 'react-native';
import type { TextInputInstance, TextInputSelectionChangeEvent } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { PreviewIcon, SourceIcon } from '../../components/EditorModeIcon';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { MarkdownView } from '../../components/MarkdownView';
import { RefPicker } from '../../components/RefPicker';
import { RefPopover } from '../../components/RefPopover';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import {
  deleteItem,
  ensureDocumentItem,
  getItem,
  listItemTitles,
  saveItem,
} from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import { hasUnsupportedSyntax, insertRef, removeRef, type RefToken, type Sel } from '../../lib/refs';
import {
  applyListContinuation,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
  type Result,
} from '../../lib/mdInsert';
import type { LoreStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'ItemEdit'>;
type Route = RouteProp<LoreStackParamList, 'ItemEdit'>;

type Mode = 'source' | 'preview';
type PopoverState = { id: string; name: string; content: string };

const AUTOSAVE_DELAY = 1500;

export function ItemEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { itemId, categoryId, isNew } = route.params;

  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState<Mode>('preview');
  const [loading, setLoading] = useState(true);
  const [nameById, setNameById] = useState<Map<string, string>>(() => new Map());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popover, setPopover] = useState<PopoverState | null>(null);

  const itemRef = useRef<LoreItemRow | null>(null);
  const titleRef = useRef('');
  const contentRef = useRef('');
  /** Last persisted { title, content } — the baseline for "dirty" checks. */
  const savedRef = useRef({ title: '', content: '' });
  const createdRef = useRef(isNew === true);
  const loadedRef = useRef(false);
  const allowLeaveRef = useRef(false);
  const leavingRef = useRef(false);
  const inputRef = useRef<TextInputInstance | null>(null);
  const selectionRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingSelRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingCursorRef = useRef<Sel | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Serialises writes so a leave-flush always runs after in-flight saves. */
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const currentTitle = useCallback(() => titleRef.current.trim() || '未命名', []);

  const enqueueSave = useCallback(() => {
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      const item = itemRef.current;
      if (!loadedRef.current || !item) {
        return;
      }
      const nextTitle = currentTitle();
      if (nextTitle === savedRef.current.title && contentRef.current === savedRef.current.content) {
        return;
      }
      try {
        const db = await getDb();
        await saveItem(db, { id: item.id, title: nextTitle, contentMd: contentRef.current });
        savedRef.current = { title: nextTitle, content: contentRef.current };
      } catch (error) {
        console.log('[Moxia] autosave item failed', error);
      }
    });
    return saveQueueRef.current;
  }, [currentTitle]);

  const scheduleAutosave = useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      enqueueSave().catch(error => console.log('[Moxia] autosave failed', error));
    }, AUTOSAVE_DELAY);
  }, [clearTimer, enqueueSave]);

  const applyItem = useCallback((item: LoreItemRow) => {
    itemRef.current = item;
    titleRef.current = item.title;
    contentRef.current = item.content_md;
    savedRef.current = { title: item.title, content: item.content_md };
    selectionRef.current = { start: item.content_md.length, end: item.content_md.length };
    setTitle(item.title);
    setContent(item.content_md);
    // Existing cards open read-only; empty cards start in source so the writer
    // can type immediately.
    setMode(item.content_md.trim() ? 'preview' : 'source');
  }, []);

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
    setCategory(cat);

    const titles = await listItemTitles(db, cat.book_id ?? item?.book_id ?? '');
    setNameById(new Map(titles.map(row => [row.id, row.title])));

    if (!item) {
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

  const isDirty = useCallback(() => {
    if (!loadedRef.current) {
      return false;
    }
    return (
      currentTitle() !== savedRef.current.title || contentRef.current !== savedRef.current.content
    );
  }, [currentTitle]);

  /**
   * Runs once when the screen is being left: flush pending edits, or — for a
   * freshly created card that was never written to — delete the empty row so it
   * does not linger in the list.
   */
  const handleLeave = useCallback(async () => {
    clearTimer();
    await saveQueueRef.current;
    const item = itemRef.current;
    if (!item) {
      return;
    }
    if (createdRef.current && !isDirty()) {
      try {
        const db = await getDb();
        await deleteItem(db, item.id);
      } catch (error) {
        console.log('[Moxia] discard empty item failed', error);
      }
      return;
    }
    await enqueueSave();
  }, [clearTimer, enqueueSave, isDirty]);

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

  // Flush pending edits when the app goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') {
        clearTimer();
        enqueueSave().catch(error => console.log('[Moxia] background save failed', error));
      }
    });
    return () => sub.remove();
  }, [clearTimer, enqueueSave]);

  const handleChangeTitle = useCallback(
    (value: string) => {
      titleRef.current = value;
      setTitle(value);
      scheduleAutosave();
    },
    [scheduleAutosave],
  );

  const handleChangeContent = useCallback(
    (value: string) => {
      const continued = applyListContinuation(contentRef.current, value);
      const next = continued ? continued.text : value;
      contentRef.current = next;
      if (continued) {
        pendingCursorRef.current = continued.selection;
      }
      setContent(next);
      scheduleAutosave();
    },
    [scheduleAutosave],
  );

  const handleSelectionChange = useCallback(
    (event: TextInputSelectionChangeEvent) => {
      selectionRef.current = event.nativeEvent.selection;
    },
    [],
  );

  const applyResult = useCallback(
    (result: Result) => {
      contentRef.current = result.text;
      selectionRef.current = result.selection;
      pendingCursorRef.current = result.selection;
      setContent(result.text);
      scheduleAutosave();
    },
    [scheduleAutosave],
  );

  useEffect(() => {
    const pending = pendingCursorRef.current;
    if (!pending || mode !== 'source') {
      return;
    }
    pendingCursorRef.current = null;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.setSelection(pending.start, pending.end);
    });
    return () => cancelAnimationFrame(raf);
  }, [content, mode]);

  const handleHeading = useCallback(
    (level: 2 | 3) => {
      applyResult(toggleHeading(contentRef.current, selectionRef.current, level));
    },
    [applyResult],
  );

  const handleUnordered = useCallback(() => {
    applyResult(toggleUnordered(contentRef.current, selectionRef.current));
  }, [applyResult]);

  const handleOrdered = useCallback(() => {
    applyResult(toggleOrdered(contentRef.current, selectionRef.current));
  }, [applyResult]);

  const handleOpenPicker = useCallback(() => {
    pendingSelRef.current = selectionRef.current;
    setPickerOpen(true);
  }, []);

  const handleSelectRef = useCallback(
    (selected: { id: string; title: string }) => {
      applyResult(insertRef(contentRef.current, pendingSelRef.current, selected.id, selected.title));
    },
    [applyResult],
  );

  const handleRefRemove = useCallback(
    (ref: RefToken) => {
      const next = removeRef(contentRef.current, ref.start, ref.end);
      contentRef.current = next;
      setContent(next);
      selectionRef.current = { start: ref.start, end: ref.start };
      scheduleAutosave();
    },
    [scheduleAutosave],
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
      navigation.push('ItemEdit', { itemId: current.id });
    }
  }, [popover, navigation]);

  const unsupported = useMemo(() => hasUnsupportedSyntax(content), [content]);
  const unsupportedLabels = useMemo(() => {
    if (!unsupported) {
      return '';
    }
    return [
      unsupported.tables ? '表格' : null,
      unsupported.images ? '图片' : null,
      unsupported.html ? 'HTML' : null,
    ]
      .filter(Boolean)
      .join(' / ');
  }, [unsupported]);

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
          onPress={() => setMode(current => (current === 'source' ? 'preview' : 'source'))}
          hitSlop={8}
          style={styles.modeButton}>
          {mode === 'source' ? (
            <PreviewIcon color={colors.text} size={15} />
          ) : (
            <SourceIcon color={colors.text} size={15} />
          )}
          <Text style={styles.modeText}>{mode === 'source' ? '预览' : '源码'}</Text>
        </Pressable>
      </View>

      {unsupported ? (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            暂不支持渲染 {unsupportedLabels}，将保留源码文本。
          </Text>
        </View>
      ) : null}

      {mode === 'source' ? (
        <KeyboardAvoidingView style={styles.editorArea} behavior="padding">
          <TextInput
            ref={inputRef}
            style={styles.editor}
            value={content}
            onChangeText={handleChangeContent}
            onSelectionChange={handleSelectionChange}
            onBlur={() => enqueueSave().catch(error => console.log('[Moxia] save failed', error))}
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
          />
        </KeyboardAvoidingView>
      ) : (
        <MarkdownView
          value={content}
          itemNameById={nameById}
          onRefPress={handleRefPress}
          onRefRemove={handleRefRemove}
          style={styles.preview}
        />
      )}

      <RefPicker
        visible={pickerOpen}
        bookId={itemRef.current.book_id}
        onSelect={handleSelectRef}
        onClose={() => setPickerOpen(false)}
      />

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
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
    paddingVertical: 0,
  },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  modeText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  headerAction: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  warning: {
    marginTop: spacing.sm,
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 6,
    backgroundColor: 'rgba(251,191,36,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.warning,
  },
  warningText: {
    color: colors.warning,
    fontSize: fontSize.xs,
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
  preview: {
    flex: 1,
  },
});
