import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputSelectionChangeEvent,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { CategoryIcon } from '../../components/CategoryIcon';
import { CheckIcon } from '../../components/CheckIcon';
import { PreviewIcon, SourceIcon } from '../../components/EditorModeIcon';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { MarkdownView } from '../../components/MarkdownView';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { getMessage } from '../../db/repos/aiMessages';
import { listCategories } from '../../db/repos/categories';
import { PRESET_CATEGORIES } from '../../db/presets';
import { resolveCardCategory } from '../../lib/adoptCards';
import { adoptDraftIntoBook, markCardAdopted, readAdoptedEntries } from '../../lib/stages';
import { DEFAULT_CATEGORY_ICONS, iconFor } from '../../lib/categoryIcon';
import {
  applyListContinuation,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
  type Result,
} from '../../lib/mdInsert';
import type { Sel } from '../../lib/refs';
import { parseReply } from '../../lib/reply';
import type { ParsedCard } from '../../lib/cards';
import type { RootStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList, 'CardDraftDetail'>;
type Route = RouteProp<RootStackParamList, 'CardDraftDetail'>;
type Mode = 'edit' | 'preview';

const EMPTY_NAMES: Map<string, string> = new Map();

/**
 * Full-page card detail for an AI card draft (常规与导向共用). Header holds the
 * 编辑/预览 icon toggle and the 采纳 button. Editing uses the shared
 * MarkdownToolbar; preview renders Markdown. The bubble list stays header-only.
 */
export function CardDraftDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { messageId, index, mode: adoptMode, bookId } = route.params;

  const [card, setCard] = useState<ParsedCard | null>(null);
  const [content, setContent] = useState('');
  const [categoryIcon, setCategoryIcon] = useState('file');
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>('preview');
  const [adopted, setAdopted] = useState(false);
  const [saving, setSaving] = useState(false);

  const contentRef = useRef('');
  const selectionRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingCursorRef = useRef<Sel | null>(null);
  const inputRef = useRef<TextInputInstance | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const db = await getDb();
      const message = await getMessage(db, messageId);
      if (!alive) {
        return;
      }
      const reply = message ? parseReply(message.content) : null;
      const found = reply && reply.type === 'cards' ? reply.items[index] ?? null : null;
      setCard(found);
      if (found) {
        contentRef.current = found.contentMd;
        setContent(found.contentMd);
        const entries = readAdoptedEntries(message?.meta_json ?? null);
        setAdopted(entries.some(entry => entry.index === index));
        let icon = 'file';
        if (bookId) {
          const categories = await listCategories(db, bookId);
          const categoryId = resolveCardCategory(found, categories);
          const category = categoryId
            ? categories.find(item => item.id === categoryId) ?? null
            : null;
          if (category) {
            icon = iconFor(category);
          }
        }
        if (icon === 'file') {
          const name = found.categoryName.trim();
          const preset = PRESET_CATEGORIES.find(item => item.name === name);
          if (preset) {
            icon = DEFAULT_CATEGORY_ICONS[preset.key] ?? 'file';
          }
        }
        setCategoryIcon(icon);
      }
      setLoading(false);
    })().catch(error => {
      console.log('[Moxia] load idea card failed', error);
      if (alive) {
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [messageId, index, bookId]);

  const handleChangeContent = useCallback((value: string) => {
    const continued = applyListContinuation(contentRef.current, value);
    const next = continued ? continued.text : value;
    contentRef.current = next;
    if (continued) {
      pendingCursorRef.current = continued.selection;
    }
    setContent(next);
  }, []);

  const handleSelectionChange = useCallback((event: TextInputSelectionChangeEvent) => {
    selectionRef.current = event.nativeEvent.selection;
  }, []);

  const applyResult = useCallback((result: Result) => {
    contentRef.current = result.text;
    selectionRef.current = result.selection;
    pendingCursorRef.current = result.selection;
    setContent(result.text);
  }, []);

  useEffect(() => {
    const pending = pendingCursorRef.current;
    if (!pending) {
      return;
    }
    pendingCursorRef.current = null;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.setSelection(pending.start, pending.end);
    });
    return () => cancelAnimationFrame(raf);
  }, [content]);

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

  const title = card ? card.title : '卡片';

  const handleAdopt = useCallback(async () => {
    if (!card || saving || adopted) {
      return;
    }
    setSaving(true);
    try {
      const edited: ParsedCard = {
        ...card,
        contentMd: contentRef.current.trim() ? contentRef.current : card.contentMd,
      };
      const db = await getDb();
      if (adoptMode === 'stage' && bookId) {
        await adoptDraftIntoBook(db, bookId, [edited]);
      }
      await markCardAdopted(db, messageId, index, edited);
      setCard(edited);
      setAdopted(true);
      toast.success('已采纳');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '采纳失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }, [card, saving, adopted, adoptMode, bookId, messageId, index, toast]);

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <View style={styles.titleWrap}>
          <CategoryIcon name={categoryIcon} size={18} color={colors.text} />
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Pressable
          onPress={() => setMode(current => (current === 'edit' ? 'preview' : 'edit'))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={mode === 'edit' ? '预览' : '编辑'}
          style={({ pressed }) => [styles.modeButton, pressed && styles.pressed]}>
          {mode === 'edit' ? (
            <PreviewIcon color={colors.text} size={18} />
          ) : (
            <SourceIcon color={colors.text} size={18} />
          )}
        </Pressable>
        <Pressable
          onPress={() => {
            handleAdopt().catch(error => console.log('[Moxia] adopt card failed', error));
          }}
          disabled={adopted || saving || !card}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={adopted ? '已采纳' : '采纳'}
          style={({ pressed }) => [
            styles.adoptButton,
            adopted && styles.adoptDone,
            (saving || !card) && styles.disabled,
            pressed && styles.pressed,
          ]}>
          <CheckIcon color={adopted ? colors.accent : colors.onAccent} size={18} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : !card ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>卡片不存在或已失效。</Text>
        </View>
      ) : mode === 'edit' ? (
        <KeyboardAvoidingView
          style={[styles.editorArea, { paddingBottom: insets.bottom }]}
          behavior="padding">
          <TextInput
            ref={inputRef}
            style={styles.editor}
            value={content}
            onChangeText={handleChangeContent}
            onSelectionChange={handleSelectionChange}
            placeholder="写下这张卡片的内容…"
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            multiline
            textAlignVertical="top"
            scrollEnabled
            autoCorrect={false}
          />
          <MarkdownToolbar
            onHeading={handleHeading}
            onUnordered={handleUnordered}
            onOrdered={handleOrdered}
          />
        </KeyboardAvoidingView>
      ) : (
        <MarkdownView
          value={content || '（卡片正文为空）'}
          itemNameById={EMPTY_NAMES}
          contentPaddingBottom={insets.bottom + spacing.xl}
        />
      )}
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
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  modeButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  adoptButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
  adoptDone: {
    backgroundColor: 'transparent',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.6,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  editorArea: {
    flex: 1,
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
});
