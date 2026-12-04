import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NavigationAction, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { ChoiceDialog } from '../../components/ChoiceDialog';
import { SaveIcon } from '../../components/SaveIcon';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import {
  createConfig,
  getConfig,
  listConfigs,
  normalizeBaseUrl,
  updateConfig,
} from '../../db/repos/aiConfigs';
import type { AiConfigRow } from '../../db/types';
import {
  PROVIDERS,
  REASONING_EFFORTS,
  getProvider,
  inferProviderByBaseUrl,
  mergeExtra,
  parseExtra,
  parseModels,
  parseReasoningEffort,
  serializeExtra,
  type ExtraJson,
  type ProviderKey,
  type ReasoningEffort,
} from '../../lib/aiProviders';
import { modelMaxOutputTokens } from '../../lib/modelLimits';
import { listModels, testConnection } from '../../lib/sse';
import type { SettingsStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { SettingIcon } from './SettingsIcons';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'AiConfigEdit'>;
type Route = RouteProp<SettingsStackParamList, 'AiConfigEdit'>;

type TestState = {
  status: 'idle' | 'testing' | 'success' | 'error';
  message: string;
};

type Form = {
  provider: ProviderKey;
  name: string;
  baseUrl: string;
  apiKey: string;
  models: string[];
  temperature: string;
  maxTokens: string;
  topP: string;
  thinkingEnabled: boolean;
  reasoningEffort: ReasoningEffort;
};

const EMPTY_FORM: Form = {
  provider: 'custom',
  name: '',
  baseUrl: '',
  apiKey: '',
  models: [],
  temperature: '0.8',
  maxTokens: '8192',
  topP: '',
  thinkingEnabled: true,
  reasoningEffort: 'high',
};

function nonEmptyModels(models: string[]): string[] {
  const out: string[] = [];
  for (const model of models) {
    const trimmed = model.trim();
    if (trimmed && !out.includes(trimmed)) {
      out.push(trimmed);
    }
  }
  return out;
}

function formFromConfig(config: AiConfigRow): Form {
  const extra = parseExtra(config.extra_json);
  const provider = extra.provider ?? inferProviderByBaseUrl(config.base_url);
  const body = extra.body ?? {};
  const listed = parseModels(config.models_json);
  const models = listed.length > 0 ? listed : config.model.trim() ? [config.model] : [];
  return {
    provider,
    name: config.name,
    baseUrl: config.base_url,
    apiKey: config.api_key,
    models,
    temperature: String(config.temperature),
    maxTokens: String(config.max_tokens),
    topP: typeof body.top_p === 'number' ? String(body.top_p) : '',
    thinkingEnabled: body.thinking?.type !== 'disabled',
    reasoningEffort: parseReasoningEffort(body.reasoning_effort) ?? 'high',
  };
}

function parseTemperature(value: string): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) {
    return 0.8;
  }
  return Math.min(2, Math.max(0, parsed));
}

function parseMaxTokens(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return 8192;
  }
  return Math.max(1, parsed);
}

export function AiConfigEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const configId = route.params?.configId;
  const isNew = !configId;

  const [config, setConfig] = useState<AiConfigRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<NavigationAction | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [usedProviders, setUsedProviders] = useState<Set<ProviderKey>>(new Set());
  const [showKey, setShowKey] = useState(false);
  const [providerSheet, setProviderSheet] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [testState, setTestState] = useState<TestState>({
    status: 'idle',
    message: '',
  });

  const formRef = useRef<Form>(EMPTY_FORM);
  const originalRef = useRef<Form>(EMPTY_FORM);
  const baseExtraRef = useRef<ExtraJson>({});
  const allowLeaveRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const db = await getDb();
      if (!configId) {
        const configs = await listConfigs(db);
        if (cancelled) {
          return;
        }
        const used = new Set<ProviderKey>();
        for (const row of configs) {
          used.add(parseExtra(row.extra_json).provider ?? inferProviderByBaseUrl(row.base_url));
        }
        const firstFree = PROVIDERS.find(p => !used.has(p.key));
        const provider = firstFree?.key ?? 'custom';
        const preset = getProvider(provider);
        const initial: Form = {
          ...EMPTY_FORM,
          provider,
          name: provider === 'custom' ? '' : preset.name,
          baseUrl: preset.baseUrl,
          models: preset.models.slice(),
          maxTokens: String(modelMaxOutputTokens(preset.models[0]) ?? 8192),
        };
        setUsedProviders(used);
        formRef.current = initial;
        originalRef.current = initial;
        setForm(initial);
        setLoading(false);
        return;
      }
      const row = await getConfig(db, configId);
      if (cancelled) {
        return;
      }
      if (row) {
        const initial = formFromConfig(row);
        formRef.current = initial;
        originalRef.current = initial;
        baseExtraRef.current = parseExtra(row.extra_json);
        setConfig(row);
        setForm(initial);
      }
      setLoading(false);
    })().catch(error => {
      console.log('[Moxia] load AI config failed', error);
      if (!cancelled) {
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [configId]);

  const updateForm = useCallback((patch: Partial<Form>) => {
    formRef.current = { ...formRef.current, ...patch };
    setForm(formRef.current);
  }, []);

  const isDirty = useCallback(() => {
    const current = formRef.current;
    const original = originalRef.current;
    return (
      current.provider !== original.provider ||
      current.name.trim() !== original.name.trim() ||
      current.baseUrl.trim() !== original.baseUrl.trim() ||
      current.apiKey.trim() !== original.apiKey.trim() ||
      nonEmptyModels(current.models).join('\u0000') !==
        nonEmptyModels(original.models).join('\u0000') ||
      current.temperature.trim() !== original.temperature.trim() ||
      current.topP.trim() !== original.topP.trim() ||
      current.thinkingEnabled !== original.thinkingEnabled ||
      current.reasoningEffort !== original.reasoningEffort
    );
  }, []);

  const validModels = useMemo(() => nonEmptyModels(form.models), [form.models]);
  const canSave =
    form.baseUrl.trim().length > 0 && validModels.length > 0;

  const persist = useCallback(async () => {
    const current = formRef.current;
    const models = nonEmptyModels(current.models);
    if (!current.baseUrl.trim() || models.length === 0) {
      throw new Error('请填写 Base URL 并至少添加一个模型');
    }
    const provider = getProvider(current.provider);
    const db = await getDb();
    const extra = mergeExtra(baseExtraRef.current, {
      provider: current.provider,
      topP: current.topP,
      thinkingEnabled: current.thinkingEnabled,
      reasoningEffort: current.reasoningEffort,
    });
    const input = {
      name: current.name.trim() || provider.name,
      base_url: normalizeBaseUrl(current.baseUrl),
      api_key: current.apiKey.trim(),
      models,
      provider: current.provider,
      temperature: parseTemperature(current.temperature),
      // Not user-editable: derive from the model's built-in ceiling, falling
      // back to the stored value for unknown / custom models.
      max_tokens: modelMaxOutputTokens(models[0]) ?? parseMaxTokens(current.maxTokens),
      extra_json: serializeExtra(extra),
    };
    if (isNew) {
      await createConfig(db, input);
    } else if (config) {
      await updateConfig(db, config.id, input);
    }
    baseExtraRef.current = extra;
    const saved: Form = { ...current, models };
    originalRef.current = saved;
    formRef.current = saved;
  }, [config, isNew]);

  const save = useCallback(async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      await persist();
      allowLeaveRef.current = true;
      navigation.goBack();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '请稍后重试。');
      setSaving(false);
    }
  }, [saving, persist, navigation, toast]);

  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', event => {
      if (allowLeaveRef.current || !isDirty()) {
        return;
      }
      event.preventDefault();
      setPendingLeave(event.data.action);
    });
    return sub;
  }, [navigation, isDirty]);

  const leave = useCallback(
    async (saveFirst: boolean) => {
      const action = pendingLeave;
      setPendingLeave(null);
      if (!action) {
        return;
      }
      if (saveFirst) {
        try {
          await persist();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : '保存失败，请稍后重试。');
          return;
        }
      }
      allowLeaveRef.current = true;
      navigation.dispatch(action);
    },
    [pendingLeave, persist, navigation, toast],
  );

  const requestConfig = useCallback(() => {
    const current = formRef.current;
    const extra = mergeExtra(baseExtraRef.current, {
      provider: current.provider,
      topP: current.topP,
      thinkingEnabled: current.thinkingEnabled,
      reasoningEffort: current.reasoningEffort,
    });
    const models = nonEmptyModels(current.models);
    return {
      base_url: normalizeBaseUrl(current.baseUrl),
      api_key: current.apiKey.trim(),
      model: models[0] ?? '',
      temperature: parseTemperature(current.temperature),
      max_tokens: modelMaxOutputTokens(models[0]) ?? parseMaxTokens(current.maxTokens),
      extra_json: serializeExtra(extra),
    };
  }, []);

  const handleTest = useCallback(async () => {
    const current = formRef.current;
    const baseUrl = normalizeBaseUrl(current.baseUrl);
    if (!baseUrl || nonEmptyModels(current.models).length === 0) {
      setTestState({ status: 'error', message: '请先填写 Base URL 并添加模型' });
      return;
    }
    setTestState({ status: 'testing', message: '正在连接…' });
    try {
      const result = await testConnection(requestConfig());
      setTestState({
        status: result.ok ? 'success' : 'error',
        message: result.message,
      });
    } catch (error) {
      setTestState({
        status: 'error',
        message: error instanceof Error ? error.message : '连接失败',
      });
    }
  }, [requestConfig]);

  const handleRefreshModels = useCallback(async () => {
    const current = formRef.current;
    if (!normalizeBaseUrl(current.baseUrl)) {
      toast.info('请先填写 Base URL。');
      return;
    }
    setRefreshing(true);
    try {
      const ids = await listModels(requestConfig());
      if (ids.length === 0) {
        toast.info('接口未返回模型，可手动添加。');
        return;
      }
      const merged = nonEmptyModels([...current.models, ...ids]);
      const next: Form = {
        ...current,
        models: merged,
      };
      formRef.current = next;
      setForm(next);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '可手动添加模型。');
    } finally {
      setRefreshing(false);
    }
  }, [requestConfig, toast]);

  const handleSelectProvider = useCallback((key: ProviderKey) => {
    setProviderSheet(false);
    if (!isNew || usedProviders.has(key)) {
      return;
    }
    const preset = getProvider(key);
    const current = formRef.current;
    const models =
      preset.models.length > 0 ? preset.models.slice() : current.models;
    const next: Form = {
      ...current,
      provider: key,
      name: key === 'custom' ? '' : preset.name,
      baseUrl: preset.baseUrl || current.baseUrl,
      models,
      maxTokens: String(modelMaxOutputTokens(models[0]) ?? parseMaxTokens(current.maxTokens)),
    };
    formRef.current = next;
    setForm(next);
  }, [isNew, usedProviders]);

  const updateModel = useCallback(
    (index: number, value: string) => {
      const current = formRef.current;
      const models = current.models.slice();
      models[index] = value;
      updateForm({ models });
    },
    [updateForm],
  );

  const addModel = useCallback(() => {
    const current = formRef.current;
    updateForm({ models: [...current.models, ''] });
  }, [updateForm]);

  const removeModel = useCallback(
    (index: number) => {
      const current = formRef.current;
      const models = current.models.filter((_, i) => i !== index);
      updateForm({ models });
    },
    [updateForm],
  );

  const title = useMemo(() => (isNew ? '新建厂商' : '编辑厂商'), [isNew]);
  const preset = getProvider(form.provider);
  const supportsThinking = preset.supportsThinking;
  const isCustom = form.provider === 'custom';

  const providerItems: ActionSheetItem[] = PROVIDERS.map(provider => {
    const used = isNew && usedProviders.has(provider.key) && provider.key !== form.provider;
    return {
      label: `${form.provider === provider.key ? '✓ ' : ''}${provider.name}${
        used ? '（已配置）' : ''
      }`,
      onPress: () => handleSelectProvider(provider.key),
      disabled: used,
    };
  });

  if (loading) {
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
        <Text style={styles.title}>{title}</Text>
        <Pressable
          onPress={handleTest}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="测试连接"
          style={styles.headerIcon}>
          {testState.status === 'testing' ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <SettingIcon name="test" color={colors.accent} size={20} />
          )}
        </Pressable>
        <Pressable
          onPress={() => {
            save().catch(error => console.log('[Moxia] save AI config failed', error));
          }}
          disabled={!canSave || saving}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存"
          style={styles.headerIcon}>
          {saving ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <SaveIcon color={canSave ? colors.accent : colors.textMuted} size={20} />
          )}
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.form, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Text style={styles.label}>厂商</Text>
        <View style={styles.providerRow}>
          {isNew ? (
            <Pressable
              onPress={() => setProviderSheet(true)}
              style={({ pressed }) => [
                styles.selector,
                styles.providerSelector,
                pressed && styles.selectorPressed,
              ]}>
              <Text style={styles.selectorText}>{preset.name}</Text>
            </Pressable>
          ) : (
            <View style={[styles.lockedField, styles.providerSelector]}>
              <Text style={styles.lockedText}>{preset.name}</Text>
            </View>
          )}
          {isCustom ? (
            <TextField
              style={styles.providerName}
              value={form.name}
              onChangeText={value => updateForm({ name: value })}
              placeholder="厂商名称"
              autoCorrect={false}
            />
          ) : null}
        </View>

        <Text style={styles.label}>Base URL</Text>
        <TextField
          value={form.baseUrl}
          onChangeText={value => updateForm({ baseUrl: value })}
          placeholder="https://api.example.com/v1"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />

        <Text style={styles.label}>API Key</Text>
        <View style={styles.keyRow}>
          <TextField
            style={styles.keyInput}
            value={form.apiKey}
            onChangeText={value => updateForm({ apiKey: value })}
            placeholder="sk-..."
            secureTextEntry={!showKey}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            onPress={() => setShowKey(value => !value)}
            hitSlop={8}
            style={styles.keyToggle}>
            <Text style={styles.keyToggleText}>{showKey ? '隐藏' : '显示'}</Text>
          </Pressable>
        </View>

        <View style={styles.modelsHeader}>
          <Text style={styles.label}>模型</Text>
          <Pressable
            onPress={() => {
              handleRefreshModels().catch(error =>
                console.log('[Moxia] refresh models failed', error),
              );
            }}
            disabled={refreshing}
            hitSlop={8}>
            <Text style={[styles.refreshText, refreshing && styles.refreshDisabled]}>
              {refreshing ? '拉取中…' : '从接口拉取'}
            </Text>
          </Pressable>
        </View>

        {form.models.map((model, index) => (
          <View key={`model-${index}`} style={styles.modelRow}>
            <TextField
              style={styles.modelInput}
              value={model}
              onChangeText={value => updateModel(index, value)}
              placeholder="模型名"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              onPress={() => removeModel(index)}
              hitSlop={8}
              style={styles.removeButton}>
              <Text style={styles.removeText}>✕</Text>
            </Pressable>
          </View>
        ))}

        <Pressable onPress={addModel} style={styles.addModelButton}>
          <Text style={styles.addModelText}>＋ 添加模型</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>高级参数</Text>

        <Text style={styles.label}>温度（0–2）</Text>
        <TextField
          value={form.temperature}
          onChangeText={value => updateForm({ temperature: value })}
          placeholder="0.8"
          keyboardType="decimal-pad"
        />

        <Text style={styles.label}>top_p（0–1，留空不发送）</Text>
        <TextField
          value={form.topP}
          onChangeText={value => updateForm({ topP: value })}
          placeholder="例如 0.9"
          keyboardType="decimal-pad"
        />

        {supportsThinking ? (
          <>
            <View style={styles.defaultRow}>
              <Text style={styles.defaultLabel}>思考模式</Text>
              <Switch
                value={form.thinkingEnabled}
                onValueChange={value => updateForm({ thinkingEnabled: value })}
                trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                thumbColor={colors.text}
              />
            </View>
            {form.thinkingEnabled ? (
              <>
                <Text style={styles.label}>思考强度</Text>
                <View style={styles.segment}>
                  {REASONING_EFFORTS.map(effort => {
                    const active = form.reasoningEffort === effort;
                    return (
                      <Pressable
                        key={effort}
                        onPress={() => updateForm({ reasoningEffort: effort })}
                        style={[styles.segmentItem, active && styles.segmentItemActive]}>
                        <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                          {effort}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </>
        ) : null}

        {testState.status !== 'idle' ? (
          <View style={styles.testRow}>
            {testState.status === 'testing' ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Text
                style={[
                  styles.testIcon,
                  testState.status === 'success' ? styles.testOk : styles.testFail,
                ]}>
                {testState.status === 'success' ? '✓' : '✕'}
              </Text>
            )}
            <Text
              style={[
                styles.testText,
                testState.status === 'success' ? styles.testOk : null,
                testState.status === 'error' ? styles.testFail : null,
              ]}>
              {testState.message}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <ActionSheet
        visible={providerSheet}
        title="选择厂商"
        items={providerItems}
        onClose={() => setProviderSheet(false)}
      />

      <ChoiceDialog
        visible={pendingLeave !== null}
        title="尚未保存"
        message="当前有未保存的更改。"
        onCancel={() => setPendingLeave(null)}
        actions={[
          { label: '取消', onPress: () => setPendingLeave(null) },
          {
            label: '直接返回',
            variant: 'danger',
            onPress: () => {
              leave(false).catch(error =>
                console.log('[Moxia] leave AI config failed', error),
              );
            },
          },
          {
            label: '保存并返回',
            variant: 'primary',
            onPress: () => {
              leave(true).catch(error =>
                console.log('[Moxia] leave AI config failed', error),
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
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  providerSelector: {
    flex: 1,
  },
  providerName: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  form: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    marginTop: spacing.xl,
  },
  selector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
  },
  selectorPressed: {
    backgroundColor: colors.surfaceAlt,
  },
  selectorText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  lockedField: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceAlt,
  },
  lockedText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  keyInput: {
    flex: 1,
  },
  keyToggle: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  keyToggleText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  modelsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  refreshText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
    marginTop: spacing.md,
  },
  refreshDisabled: {
    opacity: 0.5,
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  modelInput: {
    flex: 1,
  },
  removeButton: {
    width: 28,
    alignItems: 'center',
  },
  removeText: {
    color: colors.danger,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  addModelButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  addModelText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  segment: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segmentItemActive: {
    backgroundColor: colors.accent,
  },
  segmentText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: colors.onAccent,
  },
  defaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingVertical: spacing.xs,
  },
  defaultLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  testIcon: {
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  testText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  testOk: {
    color: colors.success,
  },
  testFail: {
    color: colors.danger,
  },
});
