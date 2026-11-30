import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputInstance,
  type TextInputSelectionChangeEvent,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NavigationAction, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { ChoiceDialog } from '../../components/ChoiceDialog';
import { MarkdownBlock } from '../../components/MarkdownView';
import { MarkdownToolbar } from '../../components/MarkdownToolbar';
import { Popover, type PopoverItem } from '../../components/Popover';
import { RefChip } from '../../components/RefChip';
import { RefPicker, type RefPickerSelection } from '../../components/RefPicker';
import { RefPopover } from '../../components/RefPopover';
import { SaveIcon } from '../../components/SaveIcon';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { buildSystemFromPrompt } from '../../ai/contextBuilder';
import { getDb } from '../../db/db';
import { presetTemplateId } from '../../db/presets';
import { listConfigs } from '../../db/repos/aiConfigs';
import { getItem, listItemTitles } from '../../db/repos/items';
import { createScene, getScene, updateScene } from '../../db/repos/scenes';
import { getTemplate, listByKind } from '../../db/repos/templates';
import type { AiConfigRow, SceneRole, SceneRow } from '../../db/types';
import { entryGroupOf, outputTemplateKeyOf } from '../../lib/sceneRole';
import {
  listSceneContextOptions,
  parseSceneContexts,
  serializeSceneContexts,
  type SceneContextOption,
} from '../../lib/sceneContexts';
import {
  REASONING_EFFORTS,
  getProvider,
  inferProviderByBaseUrl,
  parseExtra,
  parseModels,
} from '../../lib/aiProviders';
import {
  applyListContinuation,
  toggleHeading,
  toggleOrdered,
  toggleUnordered,
  type Result,
} from '../../lib/mdInsert';
import {
  findRefs,
  insertRef,
  insertTemplateRef,
  type Ref,
  type Sel,
} from '../../lib/refs';
import {
  canEditSceneField,
  parseSceneModel,
  serializeSceneModel,
  type SceneModelJson,
  type SceneReasoningEffort,
} from '../../lib/sceneModel';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'SceneEdit'>;
type Route = RouteProp<SettingsStackParamList, 'SceneEdit'>;
type TabKey = 'basic' | 'prompt';
type Mode = 'source' | 'preview';

type PopoverState = { name: string; content: string };
type Anchor = { x: number; y: number; w: number; h: number };

function clampNumber(
  value: string,
  min: number,
  max: number,
  integer = false,
): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  const bounded = Math.min(max, Math.max(min, parsed));
  return integer ? Math.trunc(bounded) : bounded;
}

export function SceneEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const sceneId = route.params?.sceneId;
  const isNew = !sceneId;

  const [scene, setScene] = useState<SceneRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<NavigationAction | null>(null);
  const [tab, setTab] = useState<TabKey>('basic');
  const [mode, setMode] = useState<Mode>('source');

  const [name, setName] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [role, setRole] = useState<SceneRole>('polish');
  const [contextKeys, setContextKeys] = useState<string[]>([]);
  const [contextOptions, setContextOptions] = useState<SceneContextOption[]>([]);
  const [configId, setConfigId] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [temperature, setTemperature] = useState('');
  const [maxTokens, setMaxTokens] = useState('');
  const [topP, setTopP] = useState('');
  const [thinkingEnabled, setThinkingEnabled] = useState(true);
  const [reasoningEffort, setReasoningEffort] = useState<SceneReasoningEffort>('high');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [nameById, setNameById] = useState<Map<string, string>>(() => new Map());
  const [preview, setPreview] = useState<string | null>(null);

  const [modelAnchor, setModelAnchor] = useState<Anchor | null>(null);
  const [roleSheet, setRoleSheet] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const modelRef = useRef<ComponentRef<typeof Pressable>>(null);

  const promptRef = useRef('');
  const selectionRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingSelRef = useRef<Sel>({ start: 0, end: 0 });
  const pendingCursorRef = useRef<Sel | null>(null);
  const inputRef = useRef<TextInputInstance | null>(null);
  const allowLeaveRef = useRef(false);
  const baselineRef = useRef({
    name: '',
    prompt: '',
    role: 'polish' as SceneRole,
    model: '{}',
    context: '[]',
  });

  const builtin = scene?.is_builtin === 1;
  const canEditBasics = canEditSceneField(scene, 'name');
  const canEditModel = canEditSceneField(scene, 'scene_model_json');

  const selectedConfig = useMemo(
    () => configs.find(config => config.id === configId) ?? null,
    [configs, configId],
  );
  const supportsThinking = useMemo(() => {
    if (!selectedConfig) {
      return false;
    }
    const provider =
      parseExtra(selectedConfig.extra_json).provider ??
      inferProviderByBaseUrl(selectedConfig.base_url);
    return getProvider(provider).supportsThinking;
  }, [selectedConfig]);

  const buildModel = useCallback((): SceneModelJson => {
    const modelJson: SceneModelJson = {};
    if (configId) {
      modelJson.configId = configId;
    }
    if (configId && model) {
      modelJson.model = model;
    }
    const temp = clampNumber(temperature, 0, 2);
    if (temp !== undefined) {
      modelJson.temperature = temp;
    }
    const tokens = clampNumber(maxTokens, 1, 200000, true);
    if (tokens !== undefined) {
      modelJson.max_tokens = tokens;
    }
    const p = clampNumber(topP, 0, 1);
    if (p !== undefined) {
      modelJson.top_p = p;
    }
    if (supportsThinking) {
      modelJson.thinking = { type: thinkingEnabled ? 'enabled' : 'disabled' };
      if (thinkingEnabled) {
        modelJson.reasoning_effort = reasoningEffort;
      }
    }
    return modelJson;
  }, [
    configId,
    model,
    temperature,
    maxTokens,
    topP,
    supportsThinking,
    thinkingEnabled,
    reasoningEffort,
  ]);

  const load = useCallback(async () => {
    const db = await getDb();
    const [configRows, skeletons, itemTitles] = await Promise.all([
      listConfigs(db),
      listByKind(db, 'skeleton'),
      bookId ? listItemTitles(db, bookId) : Promise.resolve([]),
    ]);
    setConfigs(configRows);
    const titles = new Map<string, string>();
    for (const item of itemTitles) {
      titles.set(item.id, item.title);
    }
    for (const template of skeletons) {
      titles.set(template.id, template.name);
    }
    setNameById(titles);

    if (!sceneId) {
      // New custom scenes default to the menu `polish` role.
      setRole('polish');
      setContextKeys([]);
      baselineRef.current = {
        name: '',
        prompt: '',
        role: 'polish',
        model: '{}',
        context: '[]',
      };
      setLoading(false);
      return;
    }

    const row = await getScene(db, sceneId);
    if (row) {
      const sceneModel = parseSceneModel(row.scene_model_json);
      const contexts = parseSceneContexts(row.context_json);
      setScene(row);
      setName(row.name);
      setSystemPrompt(row.system_prompt);
      promptRef.current = row.system_prompt;
      setRole(row.role);
      setContextKeys(contexts);
      setConfigId(sceneModel.configId ?? null);
      setModel(sceneModel.model ?? null);
      setTemperature(sceneModel.temperature === undefined ? '' : String(sceneModel.temperature));
      setMaxTokens(sceneModel.max_tokens === undefined ? '' : String(sceneModel.max_tokens));
      setTopP(sceneModel.top_p === undefined ? '' : String(sceneModel.top_p));
      setThinkingEnabled(sceneModel.thinking?.type !== 'disabled');
      setReasoningEffort(sceneModel.reasoning_effort ?? 'high');
      baselineRef.current = {
        name: row.name,
        prompt: row.system_prompt,
        role: row.role,
        model: serializeSceneModel(sceneModel),
        context: serializeSceneContexts(contexts),
      };
    }
    setLoading(false);
  }, [bookId, sceneId]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load scene failed', error);
      setLoading(false);
    });
  }, [load]);

  // Selectable "前置环境" options depend on the entry group (role) and whether
  // the scene is per-book (global scenes never offer per-book categories).
  useEffect(() => {
    let active = true;
    const bookScoped = !scene || scene.book_id !== null;
    getDb()
      .then(db =>
        listSceneContextOptions(db, { bookId, group: entryGroupOf(role), bookScoped }),
      )
      .then(options => {
        if (active) {
          setContextOptions(options);
        }
      })
      .catch(error => console.log('[Moxia] load scene contexts failed', error));
    return () => {
      active = false;
    };
  }, [bookId, role, scene]);

  const toggleContext = useCallback((key: string, next: boolean) => {
    setContextKeys(prev =>
      next ? (prev.includes(key) ? prev : [...prev, key]) : prev.filter(item => item !== key),
    );
  }, []);

  const currentModel = useMemo(
    () => serializeSceneModel(buildModel()),
    [buildModel],
  );

  const contextJson = useMemo(
    () => serializeSceneContexts(contextKeys),
    [contextKeys],
  );

  const isDirty = useCallback(() => {
    const baseline = baselineRef.current;
    if (scene?.is_builtin === 1) {
      return (
        promptRef.current !== baseline.prompt ||
        currentModel !== baseline.model ||
        contextJson !== baseline.context
      );
    }
    return (
      name.trim() !== baseline.name ||
      promptRef.current !== baseline.prompt ||
      role !== baseline.role ||
      currentModel !== baseline.model ||
      contextJson !== baseline.context
    );
  }, [name, role, currentModel, contextJson, scene?.is_builtin]);

  const persist = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('请填写场景名称');
    }
    if (!bookId) {
      throw new Error('没有打开的作品');
    }
    const db = await getDb();
    const patch = {
      name: trimmed,
      system_prompt: promptRef.current,
      role,
      scene_model_json: currentModel,
      context_json: contextJson,
    };
    if (isNew) {
      await createScene(db, {
        bookId,
        name: trimmed,
        role,
        systemPrompt: promptRef.current,
        sceneModelJson: currentModel,
        contexts: contextKeys,
      });
    } else if (scene) {
      await updateScene(db, scene.id, patch);
    }
    baselineRef.current = {
      name: trimmed,
      prompt: promptRef.current,
      role,
      model: currentModel,
      context: contextJson,
    };
  }, [name, bookId, currentModel, contextJson, contextKeys, isNew, scene, role]);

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

  const refs = useMemo(() => findRefs(systemPrompt), [systemPrompt]);
  const uniqueRefs = useMemo(() => {
    const seen = new Set<string>();
    const out: Ref[] = [];
    for (const ref of refs) {
      const key = `${ref.kind}:${ref.id}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      out.push(ref);
    }
    return out;
  }, [refs]);
  const cardRefs = useMemo(
    () => uniqueRefs.filter(ref => ref.kind === 'card'),
    [uniqueRefs],
  );
  const templateRefs = useMemo(
    () => uniqueRefs.filter(ref => ref.kind === 'template'),
    [uniqueRefs],
  );

  useEffect(() => {
    if (tab !== 'prompt' || mode !== 'preview') {
      return;
    }
    let active = true;
    setPreview(null);
    const sourcePrompt = scene ? scene.system_prompt : systemPrompt;
    const sourceOutput = presetTemplateId(outputTemplateKeyOf(role));
    (async () => {
      const db = await getDb();
      const assembled = await buildSystemFromPrompt(db, sourcePrompt, sourceOutput);
      if (active) {
        setPreview(assembled ?? '');
      }
    })().catch(error => {
      console.log('[Moxia] build scene preview failed', error);
      if (active) {
        setPreview('');
      }
    });
    return () => {
      active = false;
    };
  }, [tab, mode, scene, scene?.system_prompt, systemPrompt, role]);

  const handleChangeContent = useCallback((value: string) => {
    const continued = applyListContinuation(promptRef.current, value);
    const next = continued ? continued.text : value;
    promptRef.current = next;
    if (continued) {
      pendingCursorRef.current = continued.selection;
    }
    setSystemPrompt(next);
  }, []);

  const handleSelectionChange = useCallback(
    (event: TextInputSelectionChangeEvent) => {
      selectionRef.current = event.nativeEvent.selection;
    },
    [],
  );

  const applyResult = useCallback((result: Result) => {
    promptRef.current = result.text;
    selectionRef.current = result.selection;
    pendingCursorRef.current = result.selection;
    setSystemPrompt(result.text);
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
  }, [systemPrompt]);

  const handleHeading = useCallback(
    (level: 2 | 3) => {
      applyResult(toggleHeading(promptRef.current, selectionRef.current, level));
    },
    [applyResult],
  );
  const handleUnordered = useCallback(() => {
    applyResult(toggleUnordered(promptRef.current, selectionRef.current));
  }, [applyResult]);
  const handleOrdered = useCallback(() => {
    applyResult(toggleOrdered(promptRef.current, selectionRef.current));
  }, [applyResult]);

  const handleOpenPicker = useCallback(() => {
    pendingSelRef.current = selectionRef.current;
    setPickerOpen(true);
  }, []);

  const handleSelectRef = useCallback(
    (selected: RefPickerSelection) => {
      const base = promptRef.current;
      const selection = pendingSelRef.current;
      const result =
        selected.kind === 'template'
          ? insertTemplateRef(base, selection, selected.id, selected.title)
          : insertRef(base, selection, selected.id, selected.title);
      applyResult(result);
    },
    [applyResult],
  );

  const handleRefPress = useCallback(async (ref: Ref) => {
    const db = await getDb();
    if (ref.kind === 'template') {
      const template = await getTemplate(db, ref.id);
      if (template) {
        setPopover({ name: template.name, content: template.content });
      }
      return;
    }
    const item = await getItem(db, ref.id);
    if (item) {
      setPopover({ name: item.title, content: item.content_md });
    }
  }, []);

  const roleItems: ActionSheetItem[] = [
    { label: '菜单动作（润色，纯文本）', onPress: () => setRole('polish') },
    { label: '卡片生成（卡片）', onPress: () => setRole('card') },
  ];

  const modelItems: PopoverItem[] = useMemo(() => {
    const items: PopoverItem[] = [
      {
        key: 'none',
        label: '不绑定',
        active: !configId,
        onPress: () => {
          setConfigId(null);
          setModel(null);
        },
      },
    ];
    for (const config of configs) {
      const models = parseModels(config.models_json);
      const list = models.length > 0 ? models : config.model ? [config.model] : [];
      if (list.length === 0) {
        continue;
      }
      items.push({
        key: `h-${config.id}`,
        label: config.name,
        header: true,
        onPress: () => {},
      });
      for (const id of list) {
        items.push({
          key: `${config.id}-${id}`,
          label: id,
          active: configId === config.id && model === id,
          onPress: () => {
            setConfigId(config.id);
            setModel(id);
          },
        });
      }
    }
    return items;
  }, [configs, configId, model]);

  const openModelPopover = useCallback(() => {
    modelRef.current?.measureInWindow((x, y, w, h) => setModelAnchor({ x, y, w, h }));
  }, []);

  const roleLabel =
    role === 'card'
      ? '卡片生成（卡片）'
      : role === 'summary'
        ? '菜单动作（摘要，纯文本）'
        : role === 'idea'
          ? '灵感起书（卡片）'
          : '菜单动作（润色，纯文本）';
  const modelName = useMemo(() => {
    if (!configId) {
      return '未绑定';
    }
    const config = configs.find(row => row.id === configId);
    if (!config) {
      return model ?? '未绑定';
    }
    const list = parseModels(config.models_json);
    const options = list.length > 0 ? list : config.model ? [config.model] : [];
    if (model && options.includes(model)) {
      return model;
    }
    return options[0] ?? '未绑定';
  }, [configId, configs, model]);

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

  if (!isNew && !scene) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.muted}>场景不存在或已删除。</Text>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Text style={styles.headerAction}>返回</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title} numberOfLines={1}>
          {isNew ? '新建场景' : `编辑场景 · ${scene?.name ?? ''}`}
        </Text>
        <Pressable
          onPress={() => {
            save().catch(error => console.log('[Moxia] save scene failed', error));
          }}
          disabled={saving}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存"
          style={styles.saveButton}>
          {saving ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <SaveIcon color={colors.accent} size={22} />
          )}
        </Pressable>
      </View>

      <View style={styles.tabs}>
        {(
          [
            { key: 'basic', label: '基础信息' },
            { key: 'prompt', label: '系统提示词' },
          ] as { key: TabKey; label: string }[]
        ).map(item => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'basic' ? (
        <ScrollView
          contentContainerStyle={[styles.form, { paddingBottom: insets.bottom + spacing.xl }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Text style={styles.label}>名称</Text>
          <TextField
            value={name}
            onChangeText={setName}
            placeholder="场景名称"
            editable={canEditBasics}
            autoCorrect={false}
          />

          <Text style={styles.label}>归属</Text>
          <View style={styles.lockedField}>
            <Text style={styles.lockedText}>
              {isNew ? '本书（只读）' : scene?.book_id === null ? '全局（只读）' : '本书（只读）'}
            </Text>
          </View>

          <Text style={styles.label}>用途（决定入口与输出）</Text>
          {builtin ? (
            <View style={styles.lockedField}>
              <Text style={styles.lockedText}>{roleLabel}</Text>
            </View>
          ) : (
            <Pressable
              onPress={() => setRoleSheet(true)}
              style={({ pressed }) => [styles.selector, pressed && styles.pressed]}>
              <Text style={styles.selectorText}>{roleLabel}</Text>
              <Text style={styles.chevron}>▾</Text>
            </Pressable>
          )}

          <Text style={styles.label}>前置环境</Text>
          {contextOptions.length === 0 ? (
            <View style={styles.lockedField}>
              <Text style={styles.lockedText}>该用途没有可用的前置环境。</Text>
            </View>
          ) : (
            <View style={styles.contextGroup}>
              {contextOptions.map(option => {
                const checked = contextKeys.includes(option.key);
                return (
                  <View key={option.key} style={styles.contextRow}>
                    <Text style={styles.contextLabel}>{option.label}</Text>
                    <Switch
                      value={checked}
                      onValueChange={next => toggleContext(option.key, next)}
                      trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                      thumbColor={colors.text}
                    />
                  </View>
                );
              })}
              <Text style={styles.contextHint}>
                勾选后运行时会把对应内容塞入系统提示词（系统提示词预览不含前置环境）。
                「当前章」仅在章节编辑器里生效。
              </Text>
            </View>
          )}

          <Text style={styles.label}>模型</Text>
          {canEditModel ? (
            <Pressable
              ref={modelRef}
              onPress={openModelPopover}
              style={({ pressed }) => [styles.selector, pressed && styles.pressed]}>
              <Text style={styles.selectorText}>{modelName}</Text>
              <Text style={styles.chevron}>▾</Text>
            </Pressable>
          ) : (
            <View style={styles.lockedField}>
              <Text style={styles.lockedText}>{modelName}</Text>
            </View>
          )}

          <Pressable
            onPress={() => setAdvancedOpen(value => !value)}
            style={styles.advancedToggle}>
            <Text style={styles.advancedToggleText}>
              {advancedOpen ? '▾' : '▸'} 高级参数
            </Text>
          </Pressable>

          {advancedOpen ? (
            <>
              <Text style={styles.label}>temperature</Text>
              <TextField
                value={temperature}
                onChangeText={setTemperature}
                placeholder="如 0.8"
                keyboardType="decimal-pad"
                editable={canEditModel}
              />

              <Text style={styles.label}>max_tokens</Text>
              <TextField
                value={maxTokens}
                onChangeText={setMaxTokens}
                placeholder="如 2048"
                keyboardType="number-pad"
                editable={canEditModel}
              />

              <Text style={styles.label}>top_p</Text>
              <TextField
                value={topP}
                onChangeText={setTopP}
                placeholder="如 0.9"
                keyboardType="decimal-pad"
                editable={canEditModel}
              />

              {supportsThinking ? (
                <>
                  <View style={styles.switchRow}>
                    <Text style={styles.switchLabel}>思考模式</Text>
                    <Switch
                      value={thinkingEnabled}
                      onValueChange={setThinkingEnabled}
                      disabled={!canEditModel}
                      trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                      thumbColor={colors.text}
                    />
                  </View>
                  {thinkingEnabled ? (
                    <>
                      <Text style={styles.label}>思考强度</Text>
                      <View style={styles.segment}>
                        {REASONING_EFFORTS.map(effort => {
                          const active = reasoningEffort === effort;
                          return (
                            <Pressable
                              key={effort}
                              disabled={!canEditModel}
                              onPress={() => setReasoningEffort(effort)}
                              style={[
                                styles.segmentItem,
                                active && styles.segmentItemActive,
                                !canEditModel && styles.disabled,
                              ]}>
                              <Text
                                style={[
                                  styles.segmentText,
                                  active && styles.segmentTextActive,
                                ]}>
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
            </>
          ) : null}
        </ScrollView>
      ) : (
        <View style={styles.promptArea}>
          <View style={styles.relatedRow}>
            <Text style={styles.relatedLabel}>设定</Text>
            {cardRefs.length === 0 ? (
              <Text style={styles.relatedEmpty}>无</Text>
            ) : (
              cardRefs.map(ref => {
                const valid = nameById.has(ref.id);
                return (
                  <RefChip
                    key={`card-${ref.id}`}
                    name={nameById.get(ref.id) ?? ref.name}
                    invalid={!valid}
                    onPress={
                      valid
                        ? () => {
                            handleRefPress(ref).catch(error =>
                              console.log('[Moxia] open ref failed', error),
                            );
                          }
                        : undefined
                    }
                  />
                );
              })
            )}
            <Text style={styles.relatedLabel}>模板</Text>
            {templateRefs.length === 0 ? (
              <Text style={styles.relatedEmpty}>无</Text>
            ) : (
              templateRefs.map(ref => {
                const valid = nameById.has(ref.id);
                return (
                  <RefChip
                    key={`template-${ref.id}`}
                    name={nameById.get(ref.id) ?? ref.name}
                    invalid={!valid}
                    onPress={
                      valid
                        ? () => {
                            handleRefPress(ref).catch(error =>
                              console.log('[Moxia] open ref failed', error),
                            );
                          }
                        : undefined
                    }
                  />
                );
              })
            )}
          </View>

          <View style={styles.previewSwitchRow}>
            <Pressable
              onPress={() => setMode(current => (current === 'source' ? 'preview' : 'source'))}
              style={({ pressed }) => [styles.modeButton, pressed && styles.pressed]}>
              <Text style={styles.modeText}>{mode === 'source' ? '预览' : '编辑'}</Text>
            </Pressable>
          </View>

          {mode === 'source' ? (
            <View style={styles.editorArea}>
              <TextInput
                ref={inputRef}
                style={styles.editor}
                value={systemPrompt}
                onChangeText={handleChangeContent}
                onSelectionChange={handleSelectionChange}
                placeholder="系统提示词（Markdown，可用 @ 关联卡片与骨架模板）"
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
                onRef={handleOpenPicker}
              />
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={[
                styles.previewContent,
                { paddingBottom: insets.bottom + spacing.xl },
              ]}
              showsVerticalScrollIndicator={false}>
              {isDirty() ? (
                <Text style={styles.previewHint}>
                  预览为已保存内容；有未保存改动，保存后生效。
                </Text>
              ) : null}
              {preview === null ? (
                <ActivityIndicator size="small" color={colors.accent} style={styles.previewLoading} />
              ) : preview.trim() ? (
                <MarkdownBlock value={preview} itemNameById={nameById} selectable />
              ) : (
                <Text style={styles.muted}>（提示词为空）</Text>
              )}
            </ScrollView>
          )}
        </View>
      )}

      <ActionSheet
        visible={roleSheet}
        title="用途"
        items={roleItems}
        onClose={() => setRoleSheet(false)}
      />

      <Popover
        visible={modelAnchor !== null}
        items={modelItems}
        onClose={() => setModelAnchor(null)}
        bottom={modelAnchor ? height - modelAnchor.y + 6 : 0}
        right={
          modelAnchor
            ? Math.max(spacing.lg, width - (modelAnchor.x + modelAnchor.w))
            : spacing.lg
        }
      />

      <RefPicker
        visible={pickerOpen}
        bookId={bookId}
        sources={['card', 'template']}
        onSelect={handleSelectRef}
        onClose={() => setPickerOpen(false)}
      />

      <RefPopover
        visible={popover !== null}
        name={popover?.name ?? ''}
        content={popover?.content ?? ''}
        itemNameById={nameById}
        onClose={() => setPopover(null)}
      />

      <ChoiceDialog
        visible={pendingLeave !== null}
        title="尚未保存"
        message="当前场景有未保存的更改。"
        onCancel={() => setPendingLeave(null)}
        actions={[
          { label: '取消', onPress: () => setPendingLeave(null) },
          {
            label: '直接返回',
            variant: 'danger',
            onPress: () => {
              leave(false).catch(error => console.log('[Moxia] leave scene failed', error));
            },
          },
          {
            label: '保存并返回',
            variant: 'primary',
            onPress: () => {
              leave(true).catch(error => console.log('[Moxia] leave scene failed', error));
            },
          },
        ]}
      />
    </KeyboardAvoidingView>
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
  muted: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    paddingVertical: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  headerAction: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  saveButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  tab: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  tabActive: {
    backgroundColor: colors.accent,
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.onAccent,
  },
  form: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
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
  selectorText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  chevron: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  pressed: {
    opacity: 0.7,
  },
  advancedToggle: {
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
  },
  advancedToggleText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingVertical: spacing.xs,
  },
  switchLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  contextGroup: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  contextLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  contextHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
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
  disabled: {
    opacity: 0.6,
  },
  promptArea: {
    flex: 1,
  },
  relatedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  relatedLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginLeft: spacing.xs,
  },
  relatedEmpty: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginRight: spacing.xs,
  },
  previewSwitchRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  modeButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  modeText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  editorArea: {
    flex: 1,
  },
  editor: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 26,
  },
  previewContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  previewLoading: {
    marginTop: spacing.md,
  },
  previewHint: {
    color: colors.warning,
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
});
