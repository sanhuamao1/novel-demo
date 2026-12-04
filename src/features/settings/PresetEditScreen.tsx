import { useCallback, useEffect, useState } from 'react';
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
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'PresetEdit'>;
type Route = RouteProp<SettingsStackParamList, 'PresetEdit'>;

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
        setPreset(row);
        setName(row.name);
        setInstruction(row.instruction);
        setAttachments(parseContentRefs(row.attachments_json));
        setModel(parseSceneModel(row.model_json));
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

  const handleSave = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.info('预设名称不能为空。');
      return;
    }
    if (!bookId || saving) {
      return;
    }
    setSaving(true);
    try {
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
      navigation.goBack();
    } catch (error) {
      console.log('[Moxia] save preset failed', error);
      toast.error('保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }, [
    name,
    bookId,
    saving,
    preset,
    instruction,
    attachments,
    model,
    navigation,
    toast,
  ]);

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
