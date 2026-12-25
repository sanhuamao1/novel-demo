import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { CategoryIcon } from '../../components/CategoryIcon';
import { CheckIcon } from '../../components/CheckIcon';
import { ChangesOnlyToggle, DiffView } from '../../components/DiffView';
import { PreviewIcon, SourceIcon, DiffIcon, EditIcon } from '../../components/EditorModeIcon';
import { PromptDialog } from '../../components/PromptDialog';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { MarkdownView } from '../../components/MarkdownView';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { getMessage } from '../../db/repos/aiMessages';
import { listCategories } from '../../db/repos/categories';
import { getItem } from '../../db/repos/items';
import { resolveCardCategory, resolveCardIcon } from '../../lib/adoptCards';
import { buildDiff } from '../../lib/diff';
import { adoptCardFromDraft, markCardAdopted, readAdoptedEntries } from '../creation/stageService';
import { useMarkdownEditor } from '../../hooks/useMarkdownEditor';
import { readMessageMeta } from '../../lib/messageMeta';
import { hasUsableCardTitle, type ParsedCard } from '../../lib/cards';
import type { RootStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList, 'CardDraftDetail'>;
type Route = RouteProp<RootStackParamList, 'CardDraftDetail'>;
type Mode = 'diff' | 'edit' | 'preview';

const UPDATE_MODES: { key: Mode; label: string; Icon: typeof DiffIcon }[] = [
  { key: 'diff', label: '差异', Icon: DiffIcon },
  { key: 'preview', label: '预览', Icon: PreviewIcon },
  { key: 'edit', label: '编辑', Icon: EditIcon },
];

/**
 * Full-page card detail for an AI card draft (常规与导向共用). Header holds the
 * 编辑/预览 icon toggle and the 采纳 button; update drafts add a 差异 tab that
 * compares the draft against the card on disk. Editing uses the shared
 * MarkdownToolbar; preview renders Markdown. The bubble list stays header-only.
 */
export function CardDraftDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { messageId, index, mode: adoptMode, bookId, sessionId, update } = route.params;

  const [card, setCard] = useState<ParsedCard | null>(null);
  /** Current card on disk, when this draft updates an existing card. */
  const [existing, setExisting] = useState<{ title: string; contentMd: string } | null>(null);
  const [categoryIcon, setCategoryIcon] = useState('file');
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>('preview');
  const [changesOnly, setChangesOnly] = useState(false);
  const [adopted, setAdopted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const {
    content,
    contentRef,
    inputRef,
    setContent,
    handleChangeText,
    handleSelectionChange,
    heading,
    unordered,
    ordered,
  } = useMarkdownEditor();

  useEffect(() => {
    let alive = true;
    setExisting(null);
    setMode('preview');
    setChangesOnly(false);
    (async () => {
      const db = await getDb();
      const message = await getMessage(db, messageId);
      if (!alive) {
        return;
      }
      const reply = message ? readMessageMeta(message.meta_json) : null;
      const found = reply && reply.type === 'cards' ? reply.items[index] ?? null : null;
      setCard(found);
      if (found) {
        setContent(found.contentMd);
        const entries = readAdoptedEntries(message?.meta_json ?? null);
        setAdopted(entries.some(entry => entry.index === index));
        let icon = 'file';
        let categoryId: string | null = null;
        if (bookId) {
          const categories = await listCategories(db, bookId);
          icon = resolveCardIcon(found, categories);
          categoryId = resolveCardCategory(found, categories);
        }
        setCategoryIcon(icon);

        if (update && bookId && found.id && categoryId) {
          const current = await getItem(db, found.id);
          if (
            alive &&
            current &&
            current.book_id === bookId &&
            current.category_id === categoryId
          ) {
            setExisting({ title: current.title, contentMd: current.content_md });
            // Already-adopted drafts open on the clean preview; untouched ones
            // open on the diff so the pending change is front and centre.
            setMode(entries.some(entry => entry.index === index) ? 'preview' : 'diff');
          }
        }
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
  }, [messageId, index, bookId, update, setContent]);

  const segments = useMemo(
    () => (existing ? buildDiff(existing.contentMd, content) : []),
    [existing, content],
  );

  // The diff view only makes sense before adoption; once adopted it's dropped.
  const availableModes = useMemo(
    () => (adopted ? UPDATE_MODES.filter(item => item.key !== 'diff') : UPDATE_MODES),
    [adopted],
  );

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
        await adoptCardFromDraft(db, {
          bookId,
          sessionId,
          messageId,
          index,
          card: edited,
        });
      } else {
        await markCardAdopted(db, messageId, index, edited);
      }
      toast.success('已采纳');
      navigation.goBack();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '采纳失败，请稍后重试。');
      setSaving(false);
    }
  }, [
    card,
    saving,
    adopted,
    adoptMode,
    bookId,
    sessionId,
    messageId,
    index,
    toast,
    contentRef,
    navigation,
  ]);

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
        {existing ? null : (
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
        )}
        <Pressable
          onPress={() => {
            handleAdopt().catch(error => console.log('[Moxia] adopt card failed', error));
          }}
          disabled={adopted || saving || !card || !hasUsableCardTitle(card.title)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={adopted ? '已采纳' : '采纳'}
          style={({ pressed }) => [
            styles.adoptButton,
            adopted && styles.adoptDone,
            (saving || !card || !hasUsableCardTitle(card.title)) && styles.disabled,
            pressed && styles.pressed,
          ]}>
          <CheckIcon color={adopted ? colors.accent : colors.onAccent} size={18} />
        </Pressable>
      </View>

      {card && !adopted && !hasUsableCardTitle(card.title) ? (
        <Pressable onPress={() => setRenaming(true)} accessibilityRole="button"
          accessibilityLabel="填写卡片标题" style={styles.titlePrompt}>
          <Text style={styles.titleChange}>标题为「未命名」，点此填写具体名称后采纳</Text>
        </Pressable>
      ) : null}

      <PromptDialog visible={renaming} title="填写卡片标题" initialValue=""
        placeholder="卡片名称" onConfirm={value => {
          if (!hasUsableCardTitle(value)) {
            toast.error('请填写具体名称，不能使用「未命名」。');
            return;
          }
          setCard(current => current ? { ...current, title: value.trim() } : current);
          setRenaming(false);
        }} onCancel={() => setRenaming(false)} />

      {existing ? (
        <>
          <View style={styles.modeTabsRow}>
            <View style={styles.modeTabs}>
              {availableModes.map(({ key, label, Icon }) => {
                const active = mode === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setMode(key)}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: active }}
                    style={[styles.modeTab, active && styles.modeTabActive]}>
                    <Icon color={active ? colors.onAccent : colors.textMuted} size={18} />
                  </Pressable>
                );
              })}
            </View>
            {mode === 'diff' ? (
              <ChangesOnlyToggle value={changesOnly} onChange={setChangesOnly} />
            ) : null}
          </View>
          {existing.title !== card?.title ? (
            <Text style={styles.titleChange} numberOfLines={2}>
              标题：{existing.title} → {card?.title}
            </Text>
          ) : null}
        </>
      ) : null}

      {card?.initialState !== undefined ? (
        <View style={styles.initialState}>
          <Text style={styles.emptyText}>叙事初态</Text>
          {mode === 'edit' ? <TextInput value={card.initialState} style={styles.initialInput}
            accessibilityLabel="叙事初态" multiline
            onChangeText={initialState => setCard(current => current && ({ ...current, initialState }))} />
            : <Text style={styles.initialInput}>{card.initialState}</Text>}
        </View>
      ) : null}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : !card ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>卡片不存在或已失效。</Text>
        </View>
      ) : mode === 'diff' && existing ? (
        <DiffView
          segments={segments}
          emptyHint="与原卡片没有差异"
          changesOnly={changesOnly}
          onChangeOnlyChange={setChangesOnly}
          hideToggle
        />
      ) : mode === 'edit' ? (
        <KeyboardAvoidingView
          style={[styles.editorArea, { paddingBottom: insets.bottom }]}
          behavior="padding">
          <TextInput
            ref={inputRef}
            style={styles.editor}
            value={content}
            onChangeText={handleChangeText}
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
            onHeading={heading}
            onUnordered={unordered}
            onOrdered={ordered}
          />
        </KeyboardAvoidingView>
      ) : (
        <MarkdownView
          value={content || '（卡片正文为空）'}
          contentPaddingBottom={insets.bottom + spacing.xl}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  initialState: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.xs },
  initialInput: { color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm },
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
  modeTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  modeTabs: {
    flexDirection: 'row',
    gap: 2,
    padding: 2,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  modeTab: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  modeTabActive: {
    backgroundColor: colors.accent,
  },
  titleChange: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    color: colors.warning,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  titlePrompt: {
    paddingVertical: spacing.sm,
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
