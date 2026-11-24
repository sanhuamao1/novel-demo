import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AppStateStatus,
  type TextInputInstance,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PromptDialog } from '../../components/PromptDialog';
import { getDb } from '../../db/db';
import { touchBook } from '../../db/repos/books';
import { getChapter, updateChapterContent, updateChapterStatus, updateChapterTitle } from '../../db/repos/chapters';
import type { ChapterStatus } from '../../db/types';
import {
  CHAPTER_STATUS_COLOR,
  CHAPTER_STATUS_LABEL,
  CHAPTER_STATUS_OPTIONS,
  formatWordCount,
} from '../../lib/format';
import { PARAGRAPH_INDENT, applyParagraphIndent, isBlankBody, normalizeParagraphIndent } from '../../lib/text';
import { countWords } from '../../lib/wordcount';
import type { ChaptersStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'ChapterEditor'>;
type Route = RouteProp<ChaptersStackParamList, 'ChapterEditor'>;

const AUTOSAVE_DELAY = 2000;

export function ChapterEditorScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();
  const { chapterId } = route.params;

  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState<ChapterStatus>('draft');
  const [wordCount, setWordCount] = useState(0);
  const [renaming, setRenaming] = useState(false);

  const editorRef = useRef<TextInputInstance>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const textRef = useRef('');
  const lastSavedRef = useRef('');
  const loadedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!loadedRef.current) {
      return;
    }
    const value = textRef.current;
    if (value === lastSavedRef.current) {
      return;
    }
    // Don't persist an untouched indented blank (new chapter still empty).
    if (isBlankBody(value) && isBlankBody(lastSavedRef.current)) {
      return;
    }
    lastSavedRef.current = value;
    try {
      const db = await getDb();
      await updateChapterContent(db, chapterId, value, countWords(value));
      if (bookId) {
        await touchBook(db, bookId);
      }
    } catch (error) {
      console.log('[Moxia] save chapter failed', error);
    }
  }, [chapterId, bookId]);

  const load = useCallback(async () => {
    const db = await getDb();
    const chapter = await getChapter(db, chapterId);
    if (!chapter) {
      loadedRef.current = true;
      return;
    }
    setTitle(chapter.title);
    setStatus(chapter.status);
    setWordCount(chapter.word_count);

    // Blank chapters open already indented so the first line matches body
    // style. Existing content is normalized so the opening paragraph matches
    // the indentation applied to later paragraphs on Enter. Neither is written
    // back until the user actually edits.
    const blank = isBlankBody(chapter.content);
    const initial = blank ? PARAGRAPH_INDENT : normalizeParagraphIndent(chapter.content);
    textRef.current = initial;
    lastSavedRef.current = initial;
    if (blank) {
      pendingCursorRef.current = initial.length;
    }
    setText(initial);
    loadedRef.current = true;
  }, [chapterId]);

  useEffect(() => {
    load().catch(error => console.log('[Moxia] load chapter failed', error));
  }, [load]);

  // Flush on leaving the screen (back / tab switch / unmount).
  useFocusEffect(
    useCallback(() => {
      return () => {
        persist();
      };
    }, [persist]),
  );

  // Flush when the app goes to the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') {
        persist();
      }
    });
    return () => subscription.remove();
  }, [persist]);

  const scheduleAutosave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      persist();
    }, AUTOSAVE_DELAY);
  }, [persist]);

  const handleChangeText = useCallback(
    (value: string) => {
      const indented = applyParagraphIndent(textRef.current, value);
      const next = indented ? indented.text : value;

      textRef.current = next;
      setText(next);
      setWordCount(countWords(next));
      if (indented) {
        // Reposition after the text (with indent) has committed to the native
        // input; see the effect below.
        pendingCursorRef.current = indented.cursor;
      }
      scheduleAutosave();
    },
    [scheduleAutosave],
  );

  // Move the caret to just after the auto-inserted indent once the new value
  // is on screen. Doing this imperatively (instead of a controlled `selection`
  // prop) avoids Android reverting the transformed text.
  useEffect(() => {
    if (pendingCursorRef.current == null) {
      return;
    }
    const pos = pendingCursorRef.current;
    pendingCursorRef.current = null;
    const raf = requestAnimationFrame(() => {
      editorRef.current?.setSelection(pos, pos);
    });
    return () => cancelAnimationFrame(raf);
  }, [text]);

  const handleBack = useCallback(async () => {
    await persist();
    navigation.goBack();
  }, [persist, navigation]);

  const handleRename = useCallback(
    async (nextTitle: string) => {
      setRenaming(false);
      const db = await getDb();
      await updateChapterTitle(db, chapterId, nextTitle);
      setTitle(nextTitle.trim() || '未命名章节');
      if (bookId) {
        await touchBook(db, bookId);
      }
    },
    [chapterId, bookId],
  );

  const handleStatus = useCallback(
    async (next: ChapterStatus) => {
      setStatus(next);
      const db = await getDb();
      await updateChapterStatus(db, chapterId, next);
      if (bookId) {
        await touchBook(db, bookId);
      }
    },
    [chapterId, bookId],
  );

  const cycleStatus = useCallback(() => {
    const index = CHAPTER_STATUS_OPTIONS.indexOf(status);
    const next = CHAPTER_STATUS_OPTIONS[(index + 1) % CHAPTER_STATUS_OPTIONS.length];
    handleStatus(next).catch(error => console.log('[Moxia] update status failed', error));
  }, [status, handleStatus]);

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <Pressable onPress={handleBack} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Pressable style={styles.titleButton} onPress={() => setRenaming(true)}>
          <Text style={styles.title} numberOfLines={1}>
            {title || '未命名章节'}
          </Text>
        </Pressable>
        <Text style={styles.wordCount}>{formatWordCount(wordCount)} 字</Text>
        <Pressable
          onPress={cycleStatus}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`章节状态：${CHAPTER_STATUS_LABEL[status]}，点击切换`}
          style={({ pressed }) => [styles.statusButton, pressed && styles.statusButtonPressed]}>
          <View style={[styles.statusDot, { backgroundColor: CHAPTER_STATUS_COLOR[status] }]} />
          <Text style={styles.statusButtonText}>{CHAPTER_STATUS_LABEL[status]}</Text>
        </Pressable>
      </View>

      <TextInput
        ref={editorRef}
        style={styles.editor}
        value={text}
        onChangeText={handleChangeText}
        onBlur={persist}
        placeholder="开始写作…"
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.accent}
        multiline
        textAlignVertical="top"
        submitBehavior="newline"
        scrollEnabled
      />

      <View style={styles.summaryBar}>
        <Text style={styles.summaryLabel}>摘要</Text>
        <Text style={styles.summaryHint}>未生成 · 后续版本开放</Text>
      </View>

      <PromptDialog
        visible={renaming}
        title="章节标题"
        initialValue={title}
        placeholder="章节标题"
        onConfirm={handleRename}
        onCancel={() => setRenaming(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  back: {
    color: colors.text,
    fontSize: 24,
  },
  titleButton: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  wordCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  statusButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  statusButtonPressed: {
    opacity: 0.7,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusButtonText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  editor: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 26,
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  summaryLabel: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  summaryHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
});
