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
import { ModelOverrideEditor } from '../../components/ModelOverrideEditor';
import { ResetIcon } from '../../components/ResetIcon';
import { SaveIcon } from '../../components/SaveIcon';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import {
  clearCapabilityOverride,
  getCapabilityOverride,
  setCapabilityOverride,
} from '../../db/repos/capabilityOverrides';
import type { AiConfigRow } from '../../db/types';
import { getCapability } from '../../lib/capabilities';
import { isEmptySceneModel, type SceneModelJson } from '../../lib/sceneModel';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'CapabilityEdit'>;
type Route = RouteProp<SettingsStackParamList, 'CapabilityEdit'>;

function snapshot(prompt: string, model: SceneModelJson): string {
  return JSON.stringify([prompt, model]);
}

export function CapabilityEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const capabilityKey = route.params.capabilityKey;
  const capability = getCapability(capabilityKey);
  const defaultPrompt = capability?.prompt ?? '';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // The input always shows the effective prompt: the override if set, else the
  // built-in default prefilled.
  const [prompt, setPrompt] = useState('');
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [model, setModel] = useState<SceneModelJson>({});
  const savedRef = useRef('');

  const load = useCallback(async () => {
    const db = await getDb();
    const [override, configRows] = await Promise.all([
      getCapabilityOverride(db, capabilityKey),
      listConfigs(db),
    ]);
    const nextPrompt = override?.prompt ?? defaultPrompt;
    const nextModel = override?.model ?? capability?.model ?? {};
    setPrompt(nextPrompt);
    setModel(nextModel);
    savedRef.current = snapshot(nextPrompt, nextModel);
    setConfigs(configRows);
    setLoading(false);
  }, [capabilityKey, defaultPrompt, capability?.model]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load capability override failed', error);
      setLoading(false);
    });
  }, [load]);

  const isDirty = useCallback(
    () => !loading && snapshot(prompt, model) !== savedRef.current,
    [loading, prompt, model],
  );

  const persist = useCallback(async () => {
    const db = await getDb();
    const promptChanged = !!prompt.trim() && prompt.trim() !== defaultPrompt.trim();
    const modelChanged =
      !isEmptySceneModel(model) &&
      JSON.stringify(model) !== JSON.stringify(capability?.model ?? {});
    // Both equal to the built-in defaults → no override needed.
    if (!promptChanged && !modelChanged) {
      await clearCapabilityOverride(db, capabilityKey);
    } else {
      await setCapabilityOverride(db, capabilityKey, {
        ...(promptChanged ? { prompt } : {}),
        ...(modelChanged ? { model } : {}),
      });
    }
    savedRef.current = snapshot(prompt, model);
  }, [capabilityKey, prompt, defaultPrompt, model, capability?.model]);

  const guard = useUnsavedChangesGuard({
    isDirty,
    save: persist,
    onSaveError: () => toast.error('保存失败，请稍后重试。'),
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
      console.log('[Moxia] save capability override failed', error);
      toast.error('保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }, [saving, persist, guard, navigation, toast]);

  const handleReset = useCallback(async () => {
    const db = await getDb();
    await clearCapabilityOverride(db, capabilityKey);
    const nextModel = capability?.model ?? {};
    setPrompt(defaultPrompt);
    setModel(nextModel);
    savedRef.current = snapshot(defaultPrompt, nextModel);
    toast.success('已恢复默认');
  }, [capabilityKey, defaultPrompt, capability?.model, toast]);

  if (loading || !capability) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>高级编辑 · {capability.name}</Text>
        <Pressable
          onPress={handleReset}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="恢复默认">
          <ResetIcon color={colors.textMuted} size={22} />
        </Pressable>
        <Pressable
          onPress={handleSave}
          disabled={saving}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存能力覆盖"
          style={saving ? styles.headerIconDisabled : undefined}>
          <SaveIcon color={colors.accent} size={22} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.warn}>修改内置能力会全局影响所有书。</Text>

        <TextInput
          value={prompt}
          onChangeText={setPrompt}
          placeholder="系统提示词"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          multiline
          textAlignVertical="top"
          style={styles.textarea}
        />

        <ModelOverrideEditor configs={configs} value={model} onChange={setModel} />

        <View style={styles.bottomSpace} />
      </ScrollView>

      <ChoiceDialog
        visible={guard.pendingLeave}
        title="尚未保存"
        message="当前能力设置有未保存的更改。"
        onCancel={guard.cancelLeave}
        actions={[
          { label: '取消', onPress: guard.cancelLeave },
          {
            label: '直接返回',
            variant: 'danger',
            onPress: () => {
              guard.leave(false).catch(error =>
                console.log('[Moxia] leave capability failed', error),
              );
            },
          },
          {
            label: '保存并返回',
            variant: 'primary',
            onPress: () => {
              guard.leave(true).catch(error =>
                console.log('[Moxia] leave capability failed', error),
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
  warn: {
    color: colors.danger,
    fontSize: fontSize.sm,
    marginTop: spacing.lg,
  },
  textarea: {
    minHeight: 140,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.surface,
  },
  bottomSpace: {
    height: spacing.xl,
  },
});
