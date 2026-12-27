import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Keyboard,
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
import { ActionSheet } from '../../components/ActionSheet';
import { NarrativeBasics } from '../outline/NarrativeCardContent';
import { BackButton } from '../../components/BackButton';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { MenuIcon } from '../../components/MenuIcon';
import { Popover } from '../../components/Popover';
import { MentionDrawer } from '../../components/MentionDrawer';
import { PropertyGroup, PropertyRow } from '../../components/PropertyRow';
import { NarrativeForm } from '../../components/NarrativeUI';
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
import { normalizeAliases, parseAliases } from '../../lib/aliases';
import { CATEGORY } from '../../lib/keys';
import { getSetting, SETTING_AUTO_TEMPLATE } from '../../db/repos/settings';
import { listByKind } from '../../db/repos/templates';
import { splitCardModule } from '../../lib/cardModule';
import { withTemplate, writtenContent, type CardDraft } from '../../lib/cardDraft';
import { buildCategoryGeneratePrefill, templateRefForCategory } from '../../ai';
import { useAutosave } from '../../hooks/useAutosave';
import { useMarkdownEditor } from '../../hooks/useMarkdownEditor';
import type { ItemEditParams, TabParamList } from '../../nav/types';
import { colors, fontSize, spacing } from '../../theme/tokens';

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
  const [aliases, setAliases] = useState<string[]>([]);
  const [aliasDialogOpen, setAliasDialogOpen] = useState(false);
  const menuRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [menuTop, setMenuTop] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [templates, setTemplates] = useState<{ name: string; body: string; preferred: boolean }[]>([]);
  const [templateMenu, setTemplateMenu] = useState(false);
  const draft = useRef<CardDraft | null>(null);
  const itemRef = useRef<LoreItemRow | null>(null);
  const categoryRef = useRef<CategoryRow | null>(null);
  const titleRef = useRef('');
  const aliasesRef = useRef<string[]>([]);
  const savedRef = useRef({ title: '', content: '', aliases: '[]' });
  const createdBaselineRef = useRef<typeof savedRef.current | null>(null);
  const createdRef = useRef(isNew === true);
  const loadedRef = useRef(false);
  const allowLeaveRef = useRef(false);
  const leavingRef = useRef(false);
  const titleInputRef = useRef<TextInputInstance | null>(null);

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

  const bodyText = useCallback(() => writtenContent(contentRef.current, draft.current), [contentRef]);

  const insertTemplate = useCallback((template: string) => {
    const body = bodyText();
    draft.current = withTemplate(body, template);
    const { text } = draft.current;
    const start = body ? text.length : 0;
    setContent(text, { start, end: start });
  }, [bodyText, setContent]);

  const save = useCallback(async () => {
    const item = itemRef.current;
    if (!loadedRef.current || !item) {
      return;
    }
    const nextTitle = titleRef.current.trim() || '未命名';
    const body = bodyText();
    const aliasesJson = JSON.stringify(aliasesRef.current);
    if (
      nextTitle === savedRef.current.title &&
      body === savedRef.current.content &&
      aliasesJson === savedRef.current.aliases
    ) {
      return;
    }
    try {
      const db = await getDb();
      await saveItem(db, {
        id: item.id,
        title: nextTitle,
        contentMd: body,
        aliases: aliasesRef.current,
      });
      savedRef.current = { title: nextTitle, content: body, aliases: aliasesJson };
    } catch (error) {
      console.log('[Moxia] autosave item failed', error);
    }
  }, [bodyText]);

  const autosave = useAutosave({ save, delay: AUTOSAVE_DELAY });

  const applyItem = useCallback(
    (item: LoreItemRow) => {
      const itemAliases = parseAliases(item.aliases_json);
      itemRef.current = item;
      titleRef.current = item.title;
      aliasesRef.current = itemAliases;
      savedRef.current = {
        title: item.title,
        content: item.content_md,
        aliases: JSON.stringify(itemAliases),
      };
      setTitle(item.title);
      setAliases(itemAliases);
      setContent(item.content_md, {
        start: item.content_md.length,
        end: item.content_md.length,
      });
      if (createdRef.current && !createdBaselineRef.current) {
        createdBaselineRef.current = savedRef.current;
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
    try {
      const [rows, preference] = await Promise.all([
        listByKind(db, 'skeleton'),
        getSetting(db, SETTING_AUTO_TEMPLATE),
      ]);
      const ref = templateRefForCategory(cat);
      const options = rows.map(row => ({
        name: row.name,
        body: splitCardModule(row.content).template,
        preferred: !!ref && row[ref.kind] === ref.value,
      })).filter(option => option.body);
      const preferred = options.find(option => option.preferred);
      setTemplates(options.sort((a, b) => Number(b.preferred) - Number(a.preferred)));
      const canPrefill = isNew || cat.view === 'document' || cat.key === CATEGORY.outline_volume;
      if (canPrefill && preferred && preference !== 'off' && !item.content_md) {
        insertTemplate(preferred.body);
      }
    } catch (error) {
      console.log('[Moxia] load card templates failed', error);
    }
    loadedRef.current = true;
    setLoading(false);
  }, [itemId, categoryId, isNew, applyItem, insertTemplate]);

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
      titleRef.current.trim() === baseline.title &&
      bodyText() === baseline.content &&
      JSON.stringify(aliasesRef.current) === baseline.aliases
    );
  }, [bodyText]);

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
  }, [autosave, isUntouchedNewCard]);

  /** Explicit save from the header: persist immediately, then leave. */
  const handleSaveAndExit = useCallback(() => {
    autosave.cancel();
    // An explicit save always keeps the card, even if untouched (no line typed).
    createdRef.current = false;
    autosave.flush().finally(() => {
      navigation.goBack();
    });
  }, [autosave, navigation]);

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
  }, [autosave, navigation]);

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
    [autosave],
  );

  const handleChangeContent = useCallback(
    (value: string) => {
      handleChangeText(value);
      autosave.schedule();
    },
    [handleChangeText, autosave],
  );

  const handleHeading = useCallback(
    (level: 2 | 3) => {
      heading(level);
      autosave.schedule();
    },
    [heading, autosave],
  );

  const handleUnordered = useCallback(() => {
    unordered();
    autosave.schedule();
  }, [unordered, autosave]);

  const handleOrdered = useCallback(() => {
    ordered();
    autosave.schedule();
  }, [ordered, autosave]);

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

  const narrative = category?.placement === 'narrative';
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
          selectTextOnFocus={isNew && title === '未命名'}
          numberOfLines={1}
          autoCorrect={false}
        />
        <Pressable
          onPress={handleSaveAndExit}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存并返回"
          style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]}>
          <SaveIcon color={colors.accent} size={22} />
        </Pressable>
        <Pressable
          ref={menuRef}
          accessibilityRole="button"
          accessibilityLabel="更多操作"
          hitSlop={6}
          style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]}
          onPress={() => {
            Keyboard.dismiss();
            menuRef.current?.measureInWindow((_x, y, _width, height) => setMenuTop(y + height + 6));
          }}>
          <MenuIcon size={22} />
        </Pressable>
      </View>

      <Popover
        visible={menuTop !== null}
        top={menuTop ?? 0}
        onClose={() => setMenuTop(null)}
        items={[
          { key: 'ai', label: 'AI 生成', onPress: handleOpenAi },
          { key: 'mentions', label: '识别引用', onPress: () => setDrawerOpen(true) },
          { key: 'template', label: '插入模板', disabled: !templates.length, onPress: () => setTemplateMenu(true) },
        ]}
      />

      <View style={styles.properties}>
        <PropertyGroup>
          <PropertyRow label="别名" value={aliases.join('、')} onPress={() => setAliasDialogOpen(true)} />
          {narrative && (
            <NarrativeBasics id={itemRef.current.id} bookId={itemRef.current.book_id}
              onChanged={() => { createdRef.current = false; }} />
          )}
        </PropertyGroup>
      </View>

      <ActionSheet visible={templateMenu} onClose={() => setTemplateMenu(false)}
        items={templates.map(option => ({
          label: option.preferred ? option.name + '（默认）' : option.name,
          onPress: () => insertTemplate(option.body),
        }))}
      />

      <KeyboardAvoidingView
        style={[styles.editorArea, { paddingBottom: insets.bottom }]}
        behavior="padding">
        <TextInput
          ref={inputRef}
          style={styles.editor}
          value={content}
          onChangeText={handleChangeContent}
          onSelectionChange={handleSelectionChange}
          onBlur={autosave.flush}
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
        />
      </KeyboardAvoidingView>

      <NarrativeForm
        visible={aliasDialogOpen}
        title="编辑别名"
        fields={[{ key: 'aliases', label: '每行一个别名', value: aliases.join('\n') }]}
        onClose={() => setAliasDialogOpen(false)}
        onSave={async values => {
          const next = normalizeAliases(values.aliases.split('\n'));
          aliasesRef.current = next;
          setAliases(next);
          await autosave.flush();
        }}
      />

      {drawerOpen && (
        <MentionDrawer
          visible
          autoScan
          bookId={itemRef.current.book_id}
          sourceType="lore_item"
          sourceId={itemRef.current.id}
          content={bodyText()}
          onClose={() => setDrawerOpen(false)}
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
  iconButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  properties: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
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
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 26,
  },
  editorArea: {
    flex: 1,
  },
});
