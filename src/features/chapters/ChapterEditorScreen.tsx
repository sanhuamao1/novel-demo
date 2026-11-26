import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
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
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { MenuIcon } from '../../components/MenuIcon';
import { PromptDialog } from '../../components/PromptDialog';
import { getDb } from '../../db/db';
import { touchBook } from '../../db/repos/books';
import { getChapter, updateChapterContent, updateChapterStatus, updateChapterTitle } from '../../db/repos/chapters';
import { createFromChapter } from '../../db/repos/versions';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [savingVersion, setSavingVersion] = useState(false);

  const editorRef = useRef<TextInputInstance>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const textRef = useRef('');
  const lastSavedRef = useRef('');
  const titleRef = useRef('');
  const savedTitleRef = useRef('');
  const loadedRef = useRef(false);
  const firstFocusRef = useRef(true);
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

  const persistTitle = useCallback(async () => {
    if (!loadedRef.current) {
      return;
    }
    const next = titleRef.current.trim() || '未命名章节';
    if (next === savedTitleRef.current) {
      return;
    }
    savedTitleRef.current = next;
    try {
      const db = await getDb();
      await updateChapterTitle(db, chapterId, next);
      if (bookId) {
        await touchBook(db, bookId);
      }
    } catch (error) {
      console.log('[Moxia] save chapter title failed', error);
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
    titleRef.current = chapter.title;
    savedTitleRef.current = chapter.title;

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

  // Re-read the DB on return (e.g. after a rollback), skipping the initial
  // focus so it doesn't duplicate the mount effect above.
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      load().catch(error => console.log('[Moxia] reload chapter failed', error));
    }, [load]),
  );

  // Flush on leaving the screen (back / tab switch / unmount).
  useFocusEffect(
    useCallback(() => {
      return () => {
        persistTitle();
        persist();
      };
    }, [persistTitle, persist]),
  );

  // Flush when the app goes to the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') {
        persistTitle();
        persist();
      }
    });
    return () => subscription.remove();
  }, [persistTitle, persist]);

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
    await persistTitle();
    await persist();
    navigation.goBack();
  }, [persistTitle, persist, navigation]);

  const openHistory = useCallback(async () => {
    await persistTitle();
    await persist();
    navigation.navigate('VersionList', { chapterId });
  }, [persistTitle, persist, navigation, chapterId]);

  const handleSaveVersion = useCallback(
    async (note: string) => {
      setSavingVersion(false);
      try {
        await persistTitle();
        await persist();
        const db = await getDb();
        await createFromChapter(db, chapterId, 'manual', note);
        Alert.alert('已存为版本');
      } catch (error) {
        console.log('[Moxia] save version failed', error);
      }
    },
    [persistTitle, persist, chapterId],
  );

  const handleChangeTitle = useCallback((value: string) => {
    titleRef.current = value;
    setTitle(value);
  }, []);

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

  const menuItems: ActionSheetItem[] = [
    { label: '存为版本', onPress: () => setSavingVersion(true) },
    {
      label: '版本历史',
      onPress: () => {
        openHistory().catch(error => console.log('[Moxia] open history failed', error));
      },
    },
    { label: 'AI（待开发）', disabled: true, onPress: () => {} },
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <BackButton onPress={handleBack} />
        <TextInput
          style={styles.titleInput}
          value={title}
          onChangeText={handleChangeTitle}
          onBlur={persistTitle}
          placeholder="未命名章节"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          numberOfLines={1}
          autoCorrect={false}
        />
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
        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="更多操作"
          style={({ pressed }) => [styles.menuButton, pressed && styles.statusButtonPressed]}>
          <MenuIcon color={colors.textMuted} size={20} />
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

      <View style={[styles.summaryBar, { paddingBottom: insets.bottom + spacing.md }]}>
        <Text style={styles.summaryLabel}>摘要</Text>
        <Text style={styles.summaryHint}>未生成 · 后续版本开放</Text>
      </View>

      <ActionSheet
        visible={menuOpen}
        items={menuItems}
        onClose={() => setMenuOpen(false)}
      />

      <PromptDialog
        visible={savingVersion}
        title="存为版本"
        initialValue=""
        placeholder="版本备注（可选）"
        confirmLabel="保存"
        allowEmpty
        onConfirm={handleSaveVersion}
        onCancel={() => setSavingVersion(false)}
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
  titleInput: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
    paddingVertical: 0,
  },
  wordCount: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  menuButton: {
    alignItems: 'center',
    justifyContent: 'center',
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
