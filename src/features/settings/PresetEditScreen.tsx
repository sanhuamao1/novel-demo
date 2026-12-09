import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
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
import { ContentRefPicker } from '../../components/ContentRefPicker';
import { ModelOverrideEditor } from '../../components/ModelOverrideEditor';
import { SaveIcon } from '../../components/SaveIcon';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import { createPreset, getPreset, updatePreset } from '../../db/repos/presets';
import type { AiConfigRow, PresetRow } from '../../db/types';
import {
  listContentRefCandidates,
  parseContentRefs,
  refKey,
  serializeContentRefs,
  type ContentRef,
} from '../../lib/contentRefs';
import { isEmptySceneModel, parseSceneModel, serializeSceneModel, type SceneModelJson } from '../../lib/sceneModel';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'PresetEdit'>;
type Route = RouteProp<SettingsStackParamList, 'PresetEdit'>;

/** Snapshot used to detect unsaved edits. */
function fingerprintOf(values: {
  name: string;
  instruction: string;
  attachmentsJson: string;
  modelJson: string;
}): string {
  return JSON.stringify([
    values.name.trim(),
    values.instruction,
    values.attachmentsJson,
    values.modelJson,
  ]);
}

export function PresetEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const presetId = route.params?.presetId;
  const isNew = !presetId;

  const [preset, setPreset] = useState<PresetRow | null>(null);
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [nameById, setNameById] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [name, setName] = useState('');
  const [instruction, setInstruction] = useState('');
  const [attachments, setAttachments] = useState<ContentRef[]>([]);
  const [model, setModel] = useState<SceneModelJson>({});
  const savedRef = useRef(
    fingerprintOf({
      name: '',
      instruction: '',
      attachmentsJson: serializeContentRefs([]),
      modelJson: '{}',
    }),
  );

  const load = useCallback(async () => {
    if (!bookId) {
      setLoading(false);
      return;
    }
    const db = await getDb();
    const [configRows, candidates] = await Promise.all([
      listConfigs(db),
      listContentRefCandidates(db, bookId),
    ]);
    setConfigs(configRows);
    const names = new Map<string, string>();
    for (const card of candidates.cards) {
      names.set(
        refKey({ kind: 'card', id: card.id }),
        `${card.categoryName} · ${card.title}`,
      );
    }
    for (const template of candidates.templates) {
      names.set(refKey({ kind: 'template', id: template.id }), `模板 · ${template.name}`);
    }
    for (const chapter of candidates.chapters) {
      names.set(refKey({ kind: 'chapter', id: chapter.id }), `章节 · ${chapter.title}`);
    }
    setNameById(names);

    if (presetId) {
      const row = await getPreset(db, presetId);
      if (row) {
        const rowAttachments = parseContentRefs(row.attachments_json);
        const rowModel = parseSceneModel(row.model_json);
        setPreset(row);
        setName(row.name);
        setInstruction(row.instruction);
        setAttachments(rowAttachments);
        setModel(rowModel);
        savedRef.current = fingerprintOf({
          name: row.name,
          instruction: row.instruction,
          attachmentsJson: serializeContentRefs(rowAttachments),
          modelJson: isEmptySceneModel(rowModel) ? '{}' : serializeSceneModel(rowModel),
        });
      }
    }
    setLoading(false);
  }, [bookId, presetId]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load preset failed', error);
      setLoading(false);
    });
  }, [load]);

  const removeAttachment = useCallback((ref: ContentRef) => {
    const key = refKey(ref);
    setAttachments(current => current.filter(item => refKey(item) !== key));
  }, []);

  const isDirty = useCallback(
    () =>
      fingerprintOf({
        name,
        instruction,
        attachmentsJson: serializeContentRefs(attachments),
        modelJson: isEmptySceneModel(model) ? '{}' : serializeSceneModel(model),
      }) !== savedRef.current,
    [name, instruction, attachments, model],
  );

  const persist = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('预设名称不能为空。');
    }
    if (!bookId) {
      throw new Error('没有打开的作品。');
    }
    const db = await getDb();
    const attachmentsJson = serializeContentRefs(attachments);
    const modelJson = isEmptySceneModel(model) ? '{}' : serializeSceneModel(model);
    if (preset) {
      await updatePreset(db, preset.id, {
        name: trimmed,
        capability_key: 'chat',
        instruction,
        attachments_json: attachmentsJson,
        model_json: modelJson,
      });
    } else {
      await createPreset(db, {
        bookId,
        name: trimmed,
        capabilityKey: 'chat',
        instruction,
        attachmentsJson,
        modelJson,
      });
    }
    savedRef.current = fingerprintOf({ name: trimmed, instruction, attachmentsJson, modelJson });
  }, [name, instruction, attachments, model, preset, bookId]);

  const guard = useUnsavedChangesGuard({
    isDirty,
    save: persist,
    onSaveError: error =>
      toast.error(error instanceof Error ? error.message : '保存失败，请稍后重试。'),
  });

  const handleSave = useCallback(async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      await persist();
      guard.allowLeave();
      navigation.goBack();
    } catch (error) {
      console.log('[Moxia] save preset failed', error);
      toast.error(error instanceof Error ? error.message : '保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }, [saving, persist, guard, navigation, toast]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!bookId) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.muted}>没有打开的作品。</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>{preset ? '编辑预设' : '新建预设'}</Text>
        <Pressable
          onPress={handleSave}
          disabled={saving}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存预设"
          style={saving ? styles.headerIconDisabled : undefined}>
          <SaveIcon color={colors.accent} size={22} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>名称</Text>
        <TextField value={name} onChangeText={setName} placeholder="预设名称" />

        <Text style={styles.label}>提示词（可选）</Text>
        <TextInput
          value={instruction}
          onChangeText={setInstruction}
          placeholder="系统级要求，可留空；每次使用时也可在输入框直接写任务"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          multiline
          textAlignVertical="top"
          style={styles.textarea}
        />

        <Text style={styles.label}>关联内容</Text>
        <View style={styles.chips}>
          {attachments.map(ref => (
            <Pressable
              key={refKey(ref)}
              onPress={() => removeAttachment(ref)}
              style={styles.chip}>
              <Text style={styles.chipText} numberOfLines={1}>
                {nameById.get(refKey(ref)) ?? ref.id}
              </Text>
              <Text style={styles.chipRemove}>✕</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setPickerOpen(true)} style={styles.addChip}>
            <Text style={styles.addChipText}>＋ 添加</Text>
          </Pressable>
        </View>

        <ModelOverrideEditor configs={configs} value={model} onChange={setModel} />

        <View style={styles.bottomSpace} />
      </ScrollView>

      <ContentRefPicker
        visible={pickerOpen}
        bookId={bookId}
        value={attachments}
        onChange={setAttachments}
        onClose={() => setPickerOpen(false)}
      />

      <ChoiceDialog
        visible={guard.pendingLeave}
        title="尚未保存"
        message="当前预设有未保存的更改。"
        onCancel={guard.cancelLeave}
        actions={[
          { label: '取消', onPress: guard.cancelLeave },
          {
            label: '直接返回',
            variant: 'danger',
            onPress: () => {
              guard.leave(false).catch(error =>
                console.log('[Moxia] leave preset failed', error),
              );
            },
          },
          {
            label: '保存并返回',
            variant: 'primary',
            onPress: () => {
              guard.leave(true).catch(error =>
                console.log('[Moxia] leave preset failed', error),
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
  },
  muted: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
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
  },
  headerIconDisabled: {
    opacity: 0.5,
  },
  content: {
    paddingHorizontal: spacing.lg,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  textarea: {
    minHeight: 100,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.surface,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    maxWidth: '100%',
  },
  chipText: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  chipRemove: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  addChip: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  addChipText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  bottomSpace: {
    height: spacing.xl,
  },
});
