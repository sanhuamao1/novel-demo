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
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { ChoiceDialog } from '../../components/ChoiceDialog';
import { PreviewIcon, SourceIcon } from '../../components/EditorModeIcon';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { MarkdownView } from '../../components/MarkdownView';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import {
  createTemplate,
  getTemplate,
  updateTemplate,
} from '../../db/repos/templates';
import type { MdTemplateRow } from '../../db/types';
import { hasUnsupportedSyntax } from '../../lib/refs';
import { useMarkdownEditor } from '../../hooks/useMarkdownEditor';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'TemplateEdit'>;
type Route = RouteProp<SettingsStackParamList, 'TemplateEdit'>;
type Mode = 'source' | 'preview';

/** Templates rarely carry card refs; render any `[[c:..]]` by its embedded name. */
const EMPTY_NAME_MAP: Map<string, string> = new Map();

export function TemplateEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { templateId } = route.params ?? {};
  const isNew = !templateId;

  const defaultName = '新建骨架';

  const [template, setTemplate] = useState<MdTemplateRow | null>(null);
  const [name, setName] = useState(defaultName);
  const [mode, setMode] = useState<Mode>('source');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const nameRef = useRef(defaultName);
  const originalRef = useRef({ name: defaultName, content: '' });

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
    if (!templateId) {
      nameRef.current = defaultName;
      setContent('');
      originalRef.current = { name: defaultName, content: '' };
      setLoading(false);
      return;
    }
    (async () => {
      const db = await getDb();
      const row = await getTemplate(db, templateId);
      if (!row) {
        setLoading(false);
        return;
      }
      setTemplate(row);
      setName(row.name);
      setContent(row.content, { start: row.content.length, end: row.content.length });
      nameRef.current = row.name;
      originalRef.current = { name: row.name, content: row.content };
      setLoading(false);
    })().catch(error => {
      console.log('[Moxia] load template failed', error);
      setLoading(false);
    });
  }, [templateId, defaultName, setContent]);

  const isDirty = useCallback(() => {
    const trimmedName = nameRef.current.trim() || '未命名模板';
    return (
      trimmedName !== originalRef.current.name ||
      contentRef.current !== originalRef.current.content
    );
  }, [contentRef]);

  const persist = useCallback(async () => {
    const trimmedName = nameRef.current.trim() || '未命名模板';
    const db = await getDb();
    if (isNew) {
      await createTemplate(db, {
        name: trimmedName,
        kind: 'skeleton',
        content: contentRef.current,
      });
    } else if (template) {
      await updateTemplate(db, {
        id: template.id,
        name: trimmedName,
        content: contentRef.current,
      });
    }
    originalRef.current = { name: trimmedName, content: contentRef.current };
  }, [isNew, template]);

  const guard = useUnsavedChangesGuard({
    isDirty,
    save: persist,
    onSaveError: () => toast.error('保存失败，请稍后重试。'),
  });

  const save = useCallback(async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      await persist();
      guard.allowLeave();
      navigation.goBack();
    } catch (error) {
      console.log('[Moxia] save template failed', error);
      toast.error('保存失败，请稍后重试。');
      setSaving(false);
    }
  }, [saving, persist, guard, navigation, toast]);

  const handleChangeName = useCallback((value: string) => {
    nameRef.current = value;
    setName(value);
  }, []);

  const unsupported = useMemo(() => hasUnsupportedSyntax(content), [content]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!isNew && !template) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.missing}>模板不存在或已删除。</Text>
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
          value={name}
          onChangeText={handleChangeName}
          placeholder="模板名称"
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
        <Pressable onPress={save} disabled={saving} hitSlop={10}>
          <Text style={[styles.headerAction, saving && styles.headerActionDisabled]}>
            {saving ? '保存中…' : '保存'}
          </Text>
        </Pressable>
      </View>

      {unsupported && mode === 'preview' ? (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            模板包含暂不支持的语法，保存不受影响，预览可能不完整。
          </Text>
        </View>
      ) : null}

      {mode === 'source' ? (
        <KeyboardAvoidingView
          style={[styles.editorArea, { paddingBottom: insets.bottom }]}
          behavior="padding">
          <TextInput
            ref={inputRef}
            style={styles.editor}
            value={content}
            onChangeText={handleChangeText}
            onSelectionChange={handleSelectionChange}
            placeholder="模板正文（Markdown）"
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
          value={content || '（模板正文为空）'}
          itemNameById={EMPTY_NAME_MAP}
          contentPaddingBottom={insets.bottom + 24}
        />
      )}

      <ChoiceDialog
        visible={guard.pendingLeave}
        title="尚未保存"
        message="当前模板有未保存的更改。"
        onCancel={guard.cancelLeave}
        actions={[
          { label: '取消', onPress: guard.cancelLeave },
          {
            label: '直接返回',
            variant: 'danger',
            onPress: () => {
              guard.leave(false).catch(error =>
                console.log('[Moxia] leave template failed', error),
              );
            },
          },
          {
            label: '保存并返回',
            variant: 'primary',
            onPress: () => {
              guard.leave(true).catch(error =>
                console.log('[Moxia] leave template failed', error),
              );
            },
          },
        ]}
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
  headerAction: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  headerActionDisabled: {
    opacity: 0.5,
  },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
  },
  modeText: {
    color: colors.text,
    fontSize: fontSize.xs,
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
