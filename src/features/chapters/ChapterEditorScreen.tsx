import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputInstance,
  type TextInputSelectionChangeEvent,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { streamSummary } from '../../ai';
import { Popover, type PopoverItem } from '../../components/Popover';
import { BackButton } from '../../components/BackButton';
import { ChapterEventDrawer } from '../../components/ChapterEventDrawer';
import { useNarrativeLoad } from '../../components/NarrativeUI';
import { MentionDrawer } from '../../components/MentionDrawer';
import { MenuIcon } from '../../components/MenuIcon';
import { OutlineToggleIcon } from '../../components/EditorModeIcon';
import { PromptDialog } from '../../components/PromptDialog';
import { TextSkeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { touchBook } from '../../db/repos/books';
import { listChapterEventOptions } from '../../db/repos/narrativeCatalog';
import { listCategories } from '../../db/repos/categories';
import { createItem } from '../../db/repos/items';
import { addEventChapter } from '../../db/repos/eventChapters';
import { CATEGORY } from '../../lib/keys';
import {
  getChapter,
  updateChapterContent,
  updateChapterOutline,
  updateChapterStatus,
  updateChapterSummary,
  updateChapterTitle,
} from '../../db/repos/chapters';
import { listMentionsForSource } from '../../db/repos/mentions';
import { createFromChapter } from '../../db/repos/versions';
import type { ChapterStatus, ContentMentionRow } from '../../db/types';
import { listMenuCapabilities, type Capability } from '../../ai';
import { activeTargetCount } from '../../lib/mentions';
import { relativeTime } from '../../lib/time';
import { EditorAiBar, type AiAction } from './EditorAiBar';
import { PolishPopover } from './PolishPopover';
import {
  CHAPTER_STATUS_COLOR,
  CHAPTER_STATUS_LABEL,
  CHAPTER_STATUS_OPTIONS,
  formatWordCount,
} from '../../lib/format';
import { PARAGRAPH_INDENT, applyParagraphIndent, isBlankBody, normalizeParagraphIndent } from '../../lib/text';
import { countWords } from '../../lib/wordcount';
import { useAutosave } from '../../hooks/useAutosave';
import type { ChaptersStackParamList, TabParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<ChaptersStackParamList, 'ChapterEditor'>;
type Route = RouteProp<ChaptersStackParamList, 'ChapterEditor'>;
type Anchor = { x: number; y: number; w: number; h: number };

const AUTOSAVE_DELAY = 2000;

export function ChapterEditorScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const { chapterId } = route.params;

  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [outlineText, setOutlineText] = useState('');
  const [view, setView] = useState<'body' | 'outline'>(route.params.view ?? 'body');
  const [status, setStatus] = useState<ChapterStatus>('draft');
  const [wordCount, setWordCount] = useState(0);
  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);
  const [aiAnchor, setAiAnchor] = useState<Anchor | null>(null);
  const menuRef = useRef<ComponentRef<typeof Pressable>>(null);
  const aiRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [savingVersion, setSavingVersion] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [summaryAt, setSummaryAt] = useState<number | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryGenerating, setSummaryGenerating] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const creatingEvent = useRef(false);
  useEffect(() => {
    setEventsOpen(false);
  }, [chapterId]);
  const loadEvents = useCallback(async () => bookId
    ? listChapterEventOptions(await getDb(), bookId, chapterId) : [], [bookId, chapterId]);
  const chapterEvents = useNarrativeLoad(loadEvents);
  const reloadChapterEvents = chapterEvents.reload;
  useFocusEffect(useCallback(() => { reloadChapterEvents(); }, [reloadChapterEvents]));
  const eventCount = (chapterEvents.data ?? []).filter(e => e.linked).length;
  const [menuCapabilities] = useState<Capability[]>(() => listMenuCapabilities());
  const [mentionRows, setMentionRows] = useState<ContentMentionRow[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [polish, setPolish] = useState<{
    capabilityKey: string;
    selection: string;
    start: number;
    end: number;
  } | null>(null);

  const editorRef = useRef<TextInputInstance>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const textRef = useRef('');
  const outlineRef = useRef('');
  /** Last non-empty selection, kept so tapping the AI bar after the input
   *  collapses the selection still has a target to act on. */
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const lastSavedRef = useRef('');
  const lastSavedOutlineRef = useRef('');
  const titleRef = useRef('');
  const savedTitleRef = useRef('');
  const loadedRef = useRef(false);
  const firstFocusRef = useRef(true);
  const summaryAbortRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      summaryAbortRef.current?.();
      summaryAbortRef.current = null;
    };
  }, []);

  const persist = useCallback(async () => {
    if (!loadedRef.current) {
      return;
    }
    try {
      const db = await getDb();
      const body = textRef.current;
      const contentChanged =
        body !== lastSavedRef.current &&
        !(isBlankBody(body) && isBlankBody(lastSavedRef.current));
      if (contentChanged) {
        lastSavedRef.current = body;
        await updateChapterContent(db, chapterId, body, countWords(body));
        if (bookId) {
          await touchBook(db, bookId);
        }
      }
      const outline = outlineRef.current;
      if (outline !== lastSavedOutlineRef.current) {
        lastSavedOutlineRef.current = outline;
        await updateChapterOutline(db, chapterId, outline);
        if (bookId) {
          await touchBook(db, bookId);
        }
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

  const autosave = useAutosave({
    save: async () => {
      await persistTitle();
      await persist();
    },
    delay: AUTOSAVE_DELAY,
  });

  const reloadMentions = useCallback(async () => {
    try {
      const db = await getDb();
      setMentionRows(await listMentionsForSource(db, 'chapter', chapterId));
    } catch (error) {
      console.log('[Moxia] load chapter mentions failed', error);
    }
  }, [chapterId]);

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
    setSummary(chapter.summary);
    setSummaryAt(chapter.summary_at);
    setSummaryOpen(false);
    titleRef.current = chapter.title;
    savedTitleRef.current = chapter.title;

    outlineRef.current = chapter.outline;
    lastSavedOutlineRef.current = chapter.outline;
    setOutlineText(chapter.outline);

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
    await reloadMentions();
    loadedRef.current = true;
  }, [chapterId, reloadMentions]);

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
        autosave.flush().catch(() => {});
      };
    }, [autosave]),
  );

  const handleSelectionChange = useCallback((event: TextInputSelectionChangeEvent) => {
    const { start, end } = event.nativeEvent.selection;
    // Keep the last real selection; a collapsed caret must not erase it, since
    // tapping an AI-bar button can dismiss the native selection first.
    if (start !== end) {
      selectionRef.current = { start, end };
    }
  }, []);

  const scheduleAutosave = autosave.schedule;

  const handleChangeText = useCallback(
    (value: string) => {
      if (view === 'outline') {
        outlineRef.current = value;
        selectionRef.current = null;
        setOutlineText(value);
        scheduleAutosave();
        return;
      }
      const indented = applyParagraphIndent(textRef.current, value);
      const next = indented ? indented.text : value;

      textRef.current = next;
      // Any edit invalidates a cached selection.
      selectionRef.current = null;
      setText(next);
      setWordCount(countWords(next));
      if (indented) {
        // Reposition after the text (with indent) has committed to the native
        // input; see the effect below.
        pendingCursorRef.current = indented.cursor;
      }
      scheduleAutosave();
    },
    [scheduleAutosave, view],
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
    await autosave.flush();
    navigation.goBack();
  }, [autosave, navigation]);

  const openHistory = useCallback(async () => {
    await autosave.flush();
    navigation.navigate('VersionList', { chapterId });
  }, [autosave, navigation, chapterId]);

  const handleSaveVersion = useCallback(
    async (note: string) => {
      setSavingVersion(false);
      try {
        await autosave.flush();
        const db = await getDb();
        await createFromChapter(db, chapterId, 'manual', note);
        toast.success('已存为版本');
      } catch (error) {
        console.log('[Moxia] save version failed', error);
        toast.error('存为版本失败，请稍后重试。');
      }
    },
    [autosave, chapterId, toast],
  );

  const handleChangeTitle = useCallback(
    (value: string) => {
      titleRef.current = value;
      setTitle(value);
      autosave.schedule();
    },
    [autosave],
  );

  const toggleView = useCallback(() => {
    autosave.flush().catch(error => console.log('[Moxia] save before view switch failed', error));
    setView(current => (current === 'body' ? 'outline' : 'body'));
  }, [autosave]);

  const handleAiAction = useCallback(
    (capabilityKey: string) => {
      const range = selectionRef.current;
      if (!range) {
        toast.info('请先选中要处理的文字');
        return;
      }
      const selectedText = textRef.current.slice(range.start, range.end);
      if (!selectedText.trim()) {
        toast.info('请先选中要处理的文字');
        return;
      }
      setPolish({
        capabilityKey,
        selection: selectedText,
        start: range.start,
        end: range.end,
      });
    },
    [toast],
  );

  const handlePolishAdopt = useCallback(
    async (replacement: string) => {
      if (!polish) {
        throw new Error('选区已失效');
      }
      // Snapshot the persisted body first so the adopted version is revertible.
      await autosave.flush();

      const current = textRef.current;
      let start = polish.start;
      let end = polish.end;
      if (current.slice(start, end) !== polish.selection) {
        const found = current.indexOf(polish.selection);
        if (found === -1) {
          throw new Error('原文已修改，请重新选择后再润色');
        }
        start = found;
        end = found + polish.selection.length;
      }

      const db = await getDb();
      await createFromChapter(db, chapterId, 'ai_adopt');

      const next = current.slice(0, start) + replacement + current.slice(end);
      autosave.cancel();
      textRef.current = next;
      lastSavedRef.current = next;
      selectionRef.current = null;
      setText(next);
      setWordCount(countWords(next));
      await updateChapterContent(db, chapterId, next, countWords(next));
      if (bookId) {
        await touchBook(db, bookId);
      }
      setPolish(null);
    },
    [polish, autosave, chapterId, bookId],
  );

  const handleGenerateSummary = useCallback(async () => {
    if (summaryGenerating) {
      return;
    }
    await autosave.flush();
    const content = textRef.current;
    if (!content.trim()) {
      toast.info('正文为空，无法生成摘要');
      return;
    }
    summaryAbortRef.current?.();
    let buffer = '';
    setSummary(null);
    setSummaryOpen(true);
    setSummaryGenerating(true);
    summaryAbortRef.current = streamSummary({
      bookId,
      chapterId,
      chapterTitle: titleRef.current.trim() || '未命名章节',
      content,
      onDelta: delta => {
        if (!mountedRef.current) {
          return;
        }
        buffer += delta;
        setSummary(buffer);
      },
      onDone: () => {
        summaryAbortRef.current = null;
        if (!mountedRef.current) {
          return;
        }
        setSummaryGenerating(false);
        const finalText = buffer.trim();
        if (!finalText) {
          setSummary(null);
          toast.error('AI 未返回摘要');
          return;
        }
        setSummary(finalText);
        setSummaryAt(Date.now());
        getDb()
          .then(db => updateChapterSummary(db, chapterId, finalText))
          .catch(error => console.log('[Moxia] save summary failed', error));
      },
      onError: error => {
        summaryAbortRef.current = null;
        if (!mountedRef.current) {
          return;
        }
        setSummaryGenerating(false);
        setSummary(null);
        toast.error(error.message);
      },
    });
  }, [summaryGenerating, autosave, chapterId, bookId, toast]);

  const handleClearSummary = useCallback(async () => {
    try {
      const db = await getDb();
      await updateChapterSummary(db, chapterId, null);
      setSummary(null);
      setSummaryAt(null);
    } catch (error) {
      console.log('[Moxia] clear summary failed', error);
    }
  }, [chapterId]);

  const createChapterEvent = async () => {
    if (!bookId || creatingEvent.current) return;
    creatingEvent.current = true;
    try {
      const db = await getDb();
      const category = (await listCategories(db, bookId)).find(c => c.key === CATEGORY.event);
      if (!category) throw new Error('事件分类不存在。');
      const item = await createItem(db, { bookId, categoryId: category.id, content: '' });
      try { await addEventChapter(db, { eventId: item.id, chapterId }); }
      catch { toast.error('事件已创建，章节关联失败，请稍后重新关联。'); }
      setEventsOpen(false);
      chapterEvents.reload();
      navigation.navigate('ItemEdit', { itemId: item.id, categoryId: category.id, isNew: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '创建事件失败。');
    } finally { creatingEvent.current = false; }
  };

  const openScopedAi = async (mode: 'writing' | 'planning') => {
    await autosave.flush();
    navigation.getParent<BottomTabNavigationProp<TabParamList>>()?.navigate('Ai', {
      readScope: { mode, chapterId },
    });
  };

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

  const menuItems: PopoverItem[] = [
    { key: 'save-version', label: '存为版本', onPress: () => setSavingVersion(true) },
    {
      key: 'versions',
      label: '版本历史',
      onPress: () => {
        openHistory().catch(error => console.log('[Moxia] open history failed', error));
      },
    },
  ];
  const aiItems: PopoverItem[] = (['planning', 'writing'] as const).map(mode => ({
    key: mode,
    label: mode === 'planning' ? '规划' : '写作',
    onPress: () => openScopedAi(mode).catch(() => toast.error('保存章节失败，请稍后重试。')),
  }));

  // Menu capabilities drive the AI bar; each dispatches by its key.
  // Mention counts only power the header badge; defer so typing stays snappy.
  const deferredText = useDeferredValue(text);
  const activeCount = useMemo(
    () => activeTargetCount(deferredText, mentionRows),
    [deferredText, mentionRows],
  );

  const aiActions: AiAction[] = menuCapabilities.map(item =>
    item.key === 'summary'
      ? {
          key: item.key,
          label: '摘要',
          active: summaryOpen,
          onPress: () => {
            if (summaryGenerating) setSummaryOpen(true);
            else if (summary) setSummaryOpen(current => !current);
            else handleGenerateSummary().catch(() => toast.error('生成摘要失败。'));
          },
        }
      : {
          key: item.key,
          label: item.name,
          onPress: () => handleAiAction(item.key),
        },
  );

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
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
        {view === 'body' && width >= 420 ? (
          <Text style={styles.wordCount}>{formatWordCount(wordCount)} 字</Text>
        ) : null}
        <Pressable
          onPress={toggleView}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={view === 'body' ? '切换到章纲' : '切换到正文'}
          style={({ pressed }) => [
            styles.statusButton,
            view === 'outline' && styles.viewToggleActive,
            pressed && styles.statusButtonPressed,
          ]}>
          <OutlineToggleIcon
            color={view === 'outline' ? colors.onAccent : colors.text}
            size={14}
          />
          <Text
            style={[
              styles.statusButtonText,
              view === 'outline' && styles.viewToggleTextActive,
            ]}>
            {view === 'outline' ? '章纲' : '正文'}
          </Text>
        </Pressable>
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
          ref={menuRef}
          onPress={() => menuRef.current?.measureInWindow((x, y, w, h) => setMenuAnchor({ x, y, w, h }))}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="更多操作"
          style={({ pressed }) => [styles.menuButton, pressed && styles.statusButtonPressed]}>
          <MenuIcon color={colors.textMuted} size={20} />
        </Pressable>
      </View>

      {aiActions.length > 0 || view === 'body' ? (
        <EditorAiBar
          actions={aiActions}
          leading={<Pressable ref={aiRef}
            onPress={() => aiRef.current?.measureInWindow((x, y, w, h) => setAiAnchor({ x, y, w, h }))}
            accessibilityRole="button" accessibilityLabel="AI 操作" style={styles.aiButton}>
            <Text style={styles.aiButtonText}>AI ▾</Text>
          </Pressable>}
          trailing={<View style={styles.associationActions}>
            {view === 'body' ? (
              <Pressable
                onPress={() => setDrawerOpen(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="引用"
                style={({ pressed }) => [styles.refButton, pressed && styles.statusButtonPressed]}>
                <Text style={styles.refText}>
                  {activeCount > 0 ? `引用 ${activeCount}` : '引用'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="本章关联事件"
              onPress={() => setEventsOpen(true)} style={styles.refButton}>
              <Text style={styles.refText}>关联事件 {chapterEvents.error ? '· 失败' : eventCount}</Text>
            </Pressable>
          </View>}
        />
      ) : null}

      {summaryOpen ? (
        <View style={styles.summaryPanel}>
          <View style={styles.summaryHeaderRow}>
            <Text style={styles.summaryLabel}>摘要</Text>
            <Text style={styles.summaryHint}>
              {summary ? (summaryAt ? relativeTime(summaryAt) : '') : '未生成'}
            </Text>
          </View>
          {summary ? (
            <ScrollView style={styles.summaryScroll} nestedScrollEnabled>
              <Text style={styles.summaryText} selectable>
                {summary}
              </Text>
            </ScrollView>
          ) : summaryGenerating ? (
            <TextSkeleton lines={4} />
          ) : (
            <Text style={styles.summaryPlaceholder}>还没有摘要。</Text>
          )}
          <View style={styles.summaryActions}>
            {summary ? (
              <Pressable onPress={handleClearSummary} hitSlop={6}>
                <Text style={[styles.summaryAction, styles.summaryDanger]}>清空</Text>
              </Pressable>
            ) : null}
            {summary ? <Pressable onPress={handleGenerateSummary} disabled={summaryGenerating} hitSlop={6}>
              <Text
                style={[
                  styles.summaryAction,
                  summaryGenerating && styles.summaryActionDisabled,
                ]}>
                {summaryGenerating ? '生成中…' : '重新生成'}
              </Text>
            </Pressable> : null}
          </View>
        </View>
      ) : null}

      <TextInput
        ref={editorRef}
        style={styles.editor}
        value={view === 'outline' ? outlineText : text}
        onChangeText={handleChangeText}
        onSelectionChange={handleSelectionChange}
        onBlur={persist}
        placeholder={view === 'outline' ? '写下本章章纲…' : '开始写作…'}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.accent}
        multiline
        textAlignVertical="top"
        submitBehavior="newline"
        scrollEnabled
      />
      {eventsOpen && bookId ? <ChapterEventDrawer bookId={bookId} chapterId={chapterId}
        onClose={() => { setEventsOpen(false); chapterEvents.reload(); }}
        onOpen={itemId => { setEventsOpen(false); navigation.navigate('ItemPreview', { itemId }); }}
        onNew={() => { createChapterEvent(); }} /> : null}
      <PolishPopover
        visible={polish !== null}
        bookId={bookId ?? ''}
        chapterId={chapterId}
        capabilityKey={polish?.capabilityKey ?? null}
        selection={polish?.selection ?? ''}
        onClose={() => setPolish(null)}
        onAdopt={handlePolishAdopt}
      />

      <Popover
        visible={menuAnchor !== null}
        items={menuItems}
        onClose={() => setMenuAnchor(null)}
        top={menuAnchor ? menuAnchor.y + menuAnchor.h + 6 : 0}
        right={menuAnchor ? Math.max(spacing.lg, width - menuAnchor.x - menuAnchor.w) : spacing.lg}
      />
      <Popover
        visible={aiAnchor !== null}
        items={aiItems}
        onClose={() => setAiAnchor(null)}
        top={aiAnchor ? aiAnchor.y + aiAnchor.h + 6 : 0}
        right={aiAnchor ? Math.max(spacing.lg, width - aiAnchor.x - aiAnchor.w) : spacing.lg}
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

      <MentionDrawer
        visible={drawerOpen}
        bookId={bookId ?? ''}
        sourceType="chapter"
        sourceId={chapterId}
        content={text}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => {
          reloadMentions().catch(() => {});
        }}
      />
    </KeyboardAvoidingView>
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
  associationActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  aiButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 8, backgroundColor: 'rgba(56,189,248,0.16)' },
  aiButtonText: { color: colors.accent, fontSize: fontSize.xs, fontWeight: '800' },
  titleInput: {
    flex: 1,
    minWidth: 70,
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
  refButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 8,
    backgroundColor: 'rgba(52,211,153,0.16)',
  },
  refText: {
    color: colors.success,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  viewToggleActive: {
    backgroundColor: colors.accent,
  },
  viewToggleTextActive: {
    color: colors.onAccent,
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
  summaryPanel: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  summaryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  summaryScroll: {
    maxHeight: 160,
  },
  summaryPlaceholder: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  summaryText: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  summaryActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.lg,
  },
  summaryAction: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  summaryActionDisabled: {
    opacity: 0.5,
  },
  summaryDanger: {
    color: colors.danger,
  },
});
