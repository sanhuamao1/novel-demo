import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AppStateStatus,
} from 'react-native';
import type { TextInputInstance, TextInputSelectionChangeEvent } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { MarkdownView } from '../../components/MarkdownView';
import { RefPicker } from '../../components/RefPicker';
import { RefPopover } from '../../components/RefPopover';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import { ensureDocumentItem, getItem, listItemTitles, saveItem } from '../../db/repos/items';
import type { LoreItemRow } from '../../db/types';
import { hasUnsupportedSyntax, insertRef, removeRef, type RefToken, type Sel } from '../../lib/refs';
import {
  applyListContinuation,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
  type Result,
} from '../../lib/mdInsert';
import type { LoreStackParamList } from '../../nav/types';
import { colors, fontSize, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList>;
type Mode = 'source' | 'preview';
type PopoverState = { id: string; name: string; content: string };

const AUTOSAVE_DELAY = 1500;

type Props = {
  categoryId: string;
  mode: Mode;
};

/**
 * Inline editor for a document-type category's single card. Rendered inside the
 * unified category page (the source/preview toggle lives in the page header).
 * Autosaves with debounce and flushes on unmount (category switch), blur, and
 * background.
 */
export function DocumentEditor({ categoryId, mode }: Props) {
  const navigation = useNavigation<Nav>();

  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [nameById, setNameById] = useState<Map<string, string>>(() => new Map());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popover, setPopover] = useState<PopoverState | null>(null);

  const itemRef = useRef<LoreItemRow | null>(null);
  const contentRef = useRef('');
  const savedRef = useRef({ title: '', content: '' });
  const loadedRef = useRef(false);
  const inputRef = useRef<TextInputInstance | null>(null);
  const selectionRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingSelRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingCursorRef = useRef<Sel | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const enqueueSave = useCallback(() => {
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      const item = itemRef.current;
      if (!loadedRef.current || !item) {
        return;
      }
      if (contentRef.current === savedRef.current.content) {
        return;
      }
      try {
        const db = await getDb();
        await saveItem(db, { id: item.id, title: item.title, contentMd: contentRef.current });
        savedRef.current = { title: item.title, content: contentRef.current };
      } catch (error) {
        console.log('[Moxia] autosave document failed', error);
      }
    });
    return saveQueueRef.current;
  }, []);

  const scheduleAutosave = useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      enqueueSave().catch(error => console.log('[Moxia] autosave document failed', error));
    }, AUTOSAVE_DELAY);
  }, [clearTimer, enqueueSave]);

  useEffect(() => {
    let active = true;
    (async () => {
      const db = await getDb();
      const cat = await getCategory(db, categoryId);
      if (!cat) {
        if (active) {
          setLoading(false);
        }
        return;
      }
      const item = await ensureDocumentItem(db, cat);
      if (!item) {
        if (active) {
          setLoading(false);
        }
        return;
      }
      const titles = await listItemTitles(db, item.book_id);
      if (!active) {
        return;
      }
      itemRef.current = item;
      contentRef.current = item.content_md;
      savedRef.current = { title: item.title, content: item.content_md };
      selectionRef.current = { start: item.content_md.length, end: item.content_md.length };
      setContent(item.content_md);
      setNameById(new Map(titles.map(row => [row.id, row.title])));
      loadedRef.current = true;
      setLoading(false);
    })().catch(error => {
      console.log('[Moxia] load document failed', error);
      if (active) {
        setLoading(false);
      }
    });
    return () => {
      active = false;
      clearTimer();
      enqueueSave().catch(error => console.log('[Moxia] flush document failed', error));
    };
  }, [categoryId, clearTimer, enqueueSave]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') {
        clearTimer();
        enqueueSave().catch(error => console.log('[Moxia] background save failed', error));
      }
    });
    return () => sub.remove();
  }, [clearTimer, enqueueSave]);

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
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!itemRef.current) {
    return (
      <View style={styles.center}>
        <Text style={styles.missing}>分类不存在或已删除。</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.container}>
      {unsupported ? (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            暂不支持渲染 {unsupportedLabels}，将保留源码文本。
          </Text>
        </View>
      ) : null}

      {mode === 'source' ? (
        <View style={styles.editorArea}>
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
        </View>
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
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  missing: {
    color: colors.textMuted,
    fontSize: fontSize.md,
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
    paddingTop: spacing.md,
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
