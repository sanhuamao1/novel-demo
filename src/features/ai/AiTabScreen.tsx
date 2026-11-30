import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputInstance,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageBubble } from '../../components/MessageBubble';
import { HistoryIcon } from '../../components/HistoryIcon';
import { Popover, type PopoverItem } from '../../components/Popover';
import { CascadePopover, type CascadeRoot } from '../../components/CascadePopover';
import { SendIcon } from '../../components/SendIcon';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import { listMessages } from '../../db/repos/aiMessages';
import {
  findEmpty,
  getSession,
  listSessions,
  setModel,
  setScene,
  setUnread,
} from '../../db/repos/aiSessions';
import { listCategories } from '../../db/repos/categories';
import { listByCategory, listItemTitles } from '../../db/repos/items';
import { listAllScenes } from '../../db/repos/scenes';
import { getLastUsedModel, setLastUsedModel } from '../../db/repos/settings';
import type {
  AiConfigRow,
  AiMessageRow,
  AiSessionRow,
  CategoryRow,
  SceneRow,
} from '../../db/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import {
  getProvider,
  inferProviderByBaseUrl,
  parseExtra,
  parseModels,
} from '../../lib/aiProviders';
import { adoptCards, type ConflictPolicy } from '../../lib/adoptCards';
import type { AdoptEntry } from '../../components/CardReply';
import { chooseModel, parseSceneModel } from '../../lib/sceneModel';
import { formatAnswer, questionAnswered, type ReplyQuestion } from '../../lib/reply';
import type { TabParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import {
  abort,
  openSession,
  send,
  setActiveSession,
  subscribe,
} from '../../ai/conversationStore';
import { SessionSwitcherSheet } from './SessionSwitcherSheet';

async function pickInitialSession(bookId: string): Promise<AiSessionRow> {
  const db = await getDb();
  const empty = await findEmpty(db, bookId);
  if (empty) {
    return empty;
  }
  const sessions = await listSessions(db, bookId);
  if (sessions.length > 0) {
    return sessions[0];
  }
  return openSession(bookId);
}

type Anchor = { x: number; y: number; w: number; h: number };

export function AiTabScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const navigation = useNavigation<BottomTabNavigationProp<TabParamList, 'Ai'>>();
  const route = useRoute<RouteProp<TabParamList, 'Ai'>>();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const inputRef = useRef<TextInputInstance | null>(null);
  const listRef = useRef<FlatList<AiMessageRow>>(null);
  const sceneChipRef = useRef<ComponentRef<typeof Pressable>>(null);
  const modelChipRef = useRef<ComponentRef<typeof Pressable>>(null);
  /** True while the viewport is pinned to the bottom (so new content auto-follows). */
  const stickToBottomRef = useRef(true);
  const conflictResolveRef = useRef<((policy: ConflictPolicy) => void) | null>(null);
  const batchPolicyRef = useRef<ConflictPolicy | null>(null);

  const [session, setSession] = useState<AiSessionRow | null>(null);
  const [messages, setMessages] = useState<AiMessageRow[]>([]);
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [scenes, setScenes] = useState<SceneRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [adoptedMessageIds, setAdoptedMessageIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [conflict, setConflict] = useState<{ title: string; categoryName: string } | null>(
    null,
  );
  const [itemNameById, setItemNameById] = useState<Map<string, string>>(new Map());
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sceneAnchor, setSceneAnchor] = useState<Anchor | null>(null);
  const [modelAnchor, setModelAnchor] = useState<Anchor | null>(null);
  const [switcher, setSwitcher] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const [lastUsed, setLastUsed] = useState<{ configId: string; model: string } | null>(null);

  const loadMeta = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [nextConfigs, nextScenes, nextCategories, titles, last] = await Promise.all([
      listConfigs(db),
      listAllScenes(db, bookId),
      listCategories(db, bookId),
      listItemTitles(db, bookId),
      getLastUsedModel(db),
    ]);
    setConfigs(nextConfigs);
    setScenes(nextScenes);
    setCategories(nextCategories);
    setItemNameById(new Map(titles.map(item => [item.id, item.title])));
    setLastUsed(last);
  }, [bookId]);

  const load = useCallback(async () => {
    if (!bookId) {
      setLoading(false);
      return;
    }
    const db = await getDb();
    const presetSceneId = route.params?.sceneId ?? null;
    let target: AiSessionRow;
    if (presetSceneId) {
      target = await openSession(bookId, presetSceneId);
      if (target.scene_id !== presetSceneId && target.turn_count === 0) {
        await setScene(db, target.id, presetSceneId);
        target = { ...target, scene_id: presetSceneId };
      }
    } else {
      target = await pickInitialSession(bookId);
    }
    const rows = await listMessages(db, target.id);
    setSession(target);
    setMessages(rows);
    setStreaming(false);
    await setUnread(db, target.id, 0);
    await loadMeta();
    setLoading(false);
    stickToBottomRef.current = true;
    if (presetSceneId) {
      navigation.setParams({ sceneId: undefined });
    }
  }, [bookId, loadMeta, route.params?.sceneId, navigation]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load().catch(error => {
        console.log('[Moxia] load AI tab failed', error);
        setLoading(false);
      });
      setFocusTick(tick => tick + 1);
      return () => {
        setActiveSession(null);
      };
    }, [load]),
  );

  const sessionId = session?.id ?? null;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const showSub = Keyboard.addListener(showEvent, () => {
      if (stickToBottomRef.current) {
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      }
    });
    return () => {
      showSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!sessionId) {
      return;
    }
    setActiveSession(sessionId);
    const unsubscribe = subscribe(sessionId, delta => {
      setMessages(previous => {
        const index = previous.findIndex(message => message.id === delta.messageId);
        if (index === -1) {
          return previous;
        }
        const next = previous.slice();
        next[index] = { ...next[index], content: delta.content, status: delta.status };
        return next;
      });
      setStreaming(delta.status === 'streaming');
      // Follow the growing reply only while the user is pinned to the bottom.
      if (delta.status === 'streaming' && stickToBottomRef.current) {
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
      }
      if (delta.status !== 'streaming') {
        // Reload from DB so the final `meta_json` (type / error) takes effect.
        getDb()
          .then(db => Promise.all([getSession(db, sessionId), listMessages(db, sessionId)]))
          .then(([row, rows]) => {
            if (row) {
              setSession(row);
            }
            setMessages(rows);
          })
          .catch(error => console.log('[Moxia] refresh session failed', error));
      }
    });
    return () => {
      unsubscribe();
    };
  }, [sessionId, focusTick]);

  const activeScene = useMemo(
    () => (session?.scene_id ? scenes.find(scene => scene.id === session.scene_id) ?? null : null),
    [scenes, session?.scene_id],
  );

  const modelChoice = useMemo(
    () =>
      chooseModel({
        configs,
        sceneModel: activeScene ? parseSceneModel(activeScene.scene_model_json) : null,
        session: session
          ? { ai_config_id: session.ai_config_id, model: session.model }
          : null,
        lastUsed,
      }),
    [configs, activeScene, session, lastUsed],
  );

  const currentConfig = useMemo(
    () => configs.find(config => config.id === modelChoice.configId) ?? null,
    [configs, modelChoice.configId],
  );

  const sceneNameById = useMemo(
    () => new Map(scenes.map(scene => [scene.id, scene.name])),
    [scenes],
  );

  const locked = useMemo(() => messages.some(message => message.role === 'user'), [messages]);

  const currentModel = modelChoice.model;

  const sceneLabel = session?.scene_id ? activeScene?.name ?? '场景' : '默认对话';
  const configLabel = currentModel || '未配置模型';

  const refreshSession = useCallback(async () => {
    if (!session) {
      return;
    }
    const db = await getDb();
    const row = await getSession(db, session.id);
    if (row) {
      setSession(row);
    }
  }, [session]);

  const submitText = useCallback(
    async (raw: string) => {
      if (!session || !bookId) {
        return;
      }
      const text = raw.trim();
      if (!text || streaming) {
        return;
      }
      try {
        await send(session, text);
        const db = await getDb();
        const [rows, row] = await Promise.all([
          listMessages(db, session.id),
          getSession(db, session.id),
        ]);
        setMessages(rows);
        if (row) {
          setSession(row);
        }
        requestAnimationFrame(() => {
          stickToBottomRef.current = true;
          listRef.current?.scrollToEnd({ animated: true });
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '请稍后重试。');
      }
    },
    [session, bookId, streaming, toast],
  );

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text) {
      return;
    }
    setInput('');
    await submitText(text);
  }, [input, submitText]);

  const handleAnswerQuestion = useCallback(
    (question: ReplyQuestion, payload: Parameters<typeof formatAnswer>[1]) => {
      submitText(formatAnswer(question, payload)).catch(error =>
        console.log('[Moxia] answer question failed', error),
      );
    },
    [submitText],
  );

  const handleRerollQuestion = useCallback(
    (question: ReplyQuestion) => {
      submitText(`换个方向，重新给「${question.topic}」这题的选项`).catch(error =>
        console.log('[Moxia] reroll question failed', error),
      );
    },
    [submitText],
  );

  const handleStop = useCallback(() => {
    if (session) {
      abort(session.id);
    }
  }, [session]);

  const handleNewSession = useCallback(async () => {
    if (!bookId) {
      return;
    }
    try {
      const target = await openSession(bookId);
      const db = await getDb();
      const rows = await listMessages(db, target.id);
      setSession(target);
      setMessages(rows);
      setStreaming(false);
      setInput('');
      stickToBottomRef.current = true;
      await setUnread(db, target.id, 0);
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: false });
        inputRef.current?.focus();
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '请稍后重试。');
    }
  }, [bookId, toast]);

  const handleActiveDeleted = useCallback(() => {
    handleNewSession().catch(error => console.log('[Moxia] new session failed', error));
  }, [handleNewSession]);

  const handleSelectSession = useCallback(async (target: AiSessionRow) => {
    setSwitcher(false);
    try {
      const db = await getDb();
      const rows = await listMessages(db, target.id);
      setSession(target);
      setMessages(rows);
      setStreaming(false);
      stickToBottomRef.current = true;
      await setUnread(db, target.id, 0);
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
    } catch (error) {
      console.log('[Moxia] select session failed', error);
    }
  }, []);

  const handleSceneSelect = useCallback(
    async (sceneId: string | null) => {
      setSceneAnchor(null);
      if (!session || locked) {
        return;
      }
      try {
        const db = await getDb();
        await setScene(db, session.id, sceneId);
        const scene = sceneId ? scenes.find(row => row.id === sceneId) ?? null : null;
        const bound = scene ? parseSceneModel(scene.scene_model_json) : {};
        if (scene && bound.configId) {
          const choice = chooseModel({
            configs,
            sceneModel: bound,
            session: { ai_config_id: bound.configId, model: null },
            lastUsed,
          });
          await setModel(db, session.id, choice.configId, choice.model || null);
          setSession({
            ...session,
            scene_id: sceneId,
            ai_config_id: choice.configId,
            model: choice.model || null,
          });
        } else {
          setSession({ ...session, scene_id: sceneId });
        }
      } catch (error) {
        console.log('[Moxia] set scene failed', error);
      }
    },
    [session, locked, scenes, configs, lastUsed],
  );

  const handleModelSelect = useCallback(
    async (configId: string, model: string) => {
      setModelAnchor(null);
      if (!session) {
        return;
      }
      try {
        const db = await getDb();
        await setModel(db, session.id, configId, model);
        await setLastUsedModel(db, { configId, model });
        setSession({ ...session, ai_config_id: configId, model });
        setLastUsed({ configId, model });
      } catch (error) {
        console.log('[Moxia] set model failed', error);
      }
    },
    [session],
  );

  const openScenePopover = useCallback(() => {
    if (locked) {
      return;
    }
    sceneChipRef.current?.measureInWindow((x, y, w, h) => setSceneAnchor({ x, y, w, h }));
  }, [locked]);

  const openModelPopover = useCallback(() => {
    if (configs.length === 0) {
      toast.info('请先在设置 · AI 配置里添加模型。');
      return;
    }
    modelChipRef.current?.measureInWindow((x, y, w, h) => setModelAnchor({ x, y, w, h }));
  }, [configs.length, toast]);

  const sceneRoots: CascadeRoot[] = useMemo(() => {
    const currentSceneId = session?.scene_id ?? null;
    const cardScenes = scenes.filter(scene => scene.role === 'card');

    const selectScene = (sceneId: string | null) => {
      handleSceneSelect(sceneId).catch(error =>
        console.log('[Moxia] scene select failed', error),
      );
    };

    const roots: CascadeRoot[] = [
      {
        key: 'default',
        label: '默认对话',
        active: currentSceneId === null,
        onPress: () => selectScene(null),
      },
    ];

    if (cardScenes.length > 0) {
      roots.push({
        key: 'card',
        label: '生成器',
        children: cardScenes.map(scene => ({
          key: scene.id,
          label: scene.name,
          active: currentSceneId === scene.id,
          onPress: () => selectScene(scene.id),
        })),
      });
    }

    return roots;
  }, [scenes, session?.scene_id, handleSceneSelect]);

  const modelItems: PopoverItem[] = useMemo(() => {
    const items: PopoverItem[] = [];
    for (const config of configs) {
      const models = parseModels(config.models_json);
      const list = models.length > 0 ? models : config.model ? [config.model] : [];
      if (list.length === 0) {
        continue;
      }
      const providerName =
        config.name.trim() ||
        getProvider(
          parseExtra(config.extra_json).provider ?? inferProviderByBaseUrl(config.base_url),
        ).name;
      items.push({
        key: `h-${config.id}`,
        label: providerName,
        header: true,
        onPress: () => {},
      });
      for (const model of list) {
        const active = currentConfig?.id === config.id && currentModel === model;
        items.push({
          key: `${config.id}-${model}`,
          label: model,
          active,
          onPress: () => {
            handleModelSelect(config.id, model).catch(error =>
              console.log('[Moxia] model select failed', error),
            );
          },
        });
      }
    }
    return items;
  }, [configs, currentConfig?.id, currentModel, handleModelSelect]);

  const askConflict = useCallback((title: string, categoryName: string) => {
    return new Promise<ConflictPolicy>(resolve => {
      conflictResolveRef.current = resolve;
      setConflict({ title, categoryName });
    });
  }, []);

  const finishConflict = useCallback((policy: ConflictPolicy, applyAll: boolean) => {
    if (applyAll) {
      batchPolicyRef.current = policy;
    }
    setConflict(null);
    const resolve = conflictResolveRef.current;
    conflictResolveRef.current = null;
    resolve?.(policy);
  }, []);

  const handleAdoptCards = useCallback(
    async (messageId: string, entries: AdoptEntry[]) => {
      if (!bookId) {
        return;
      }
      try {
        const db = await getDb();
        batchPolicyRef.current = null;
        const items: {
          categoryId: string;
          title: string;
          contentMd: string;
          policy?: ConflictPolicy;
        }[] = [];
        let empty = 0;
        const planned = new Map<string, Set<string>>();

        for (const entry of entries) {
          const contentMd = entry.card.contentMd.trim();
          const category = categories.find(row => row.id === entry.categoryId);
          if (!contentMd || !category) {
            empty += 1;
            continue;
          }
          const title = entry.card.title.trim() || '未命名';
          let policy: ConflictPolicy | undefined;
          if (category.view === 'card') {
            const rows = await listByCategory(db, category.id);
            const taken = new Set(rows.map(row => row.title.trim()));
            const pending = planned.get(category.id);
            if (pending) {
              for (const value of pending) {
                taken.add(value);
              }
            }
            if (taken.has(title)) {
              policy = batchPolicyRef.current ?? (await askConflict(title, category.name));
            }
            const queued = planned.get(category.id) ?? new Set<string>();
            queued.add(title);
            planned.set(category.id, queued);
          }
          items.push({ categoryId: entry.categoryId, title, contentMd, policy });
        }

        const result = await adoptCards(db, { bookId, items });
        setAdoptedMessageIds(previous => {
          const next = new Set(previous);
          next.add(messageId);
          return next;
        });
        await loadMeta();
        toast.success(
          `采纳完成：新建 ${result.created} · 覆盖 ${result.overwritten} · 跳过 ${result.skipped + empty}`,
        );
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '请稍后重试。');
      }
    },
    [bookId, categories, askConflict, loadMeta, toast],
  );

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const distance = contentSize.height - contentOffset.y - layoutMeasurement.height;
      stickToBottomRef.current = distance < 40;
    },
    [],
  );

  const handleContentSizeChange = useCallback(() => {
    // Fires after layout, so this reliably lands at the bottom on first show.
    if (stickToBottomRef.current) {
      listRef.current?.scrollToEnd({ animated: false });
    }
  }, []);

  const renderMessage = useCallback(
    ({ item, index }: { item: AiMessageRow; index: number }) => {
      return (
        <MessageBubble
          role={item.role}
          content={item.content}
          status={item.status}
          metaJson={item.meta_json}
          itemNameById={itemNameById}
          categories={categories}
          adopted={adoptedMessageIds.has(item.id)}
          onAdopt={entries => {
            handleAdoptCards(item.id, entries).catch(error =>
              console.log('[Moxia] adopt cards failed', error),
            );
          }}
          questionAnswered={questionAnswered(messages, index)}
          questionAnswerText={messages
            .slice(index + 1)
            .find(message => message.role === 'user')?.content}
          onAnswerQuestion={handleAnswerQuestion}
          onReroll={handleRerollQuestion}
        />
      );
    },
    [
      itemNameById,
      categories,
      adoptedMessageIds,
      handleAdoptCards,
      messages,
      handleAnswerQuestion,
      handleRerollQuestion,
    ],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <Pressable onPress={() => setSwitcher(true)} hitSlop={10} style={styles.historyButton}>
          <HistoryIcon color={colors.textMuted} />
        </Pressable>
        <Pressable style={styles.titleWrap} onPress={() => setSwitcher(true)} hitSlop={6}>
          <Text style={styles.title} numberOfLines={1}>
            {session?.title ?? 'AI'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            handleNewSession().catch(error => console.log('[Moxia] new session failed', error));
          }}
          hitSlop={10}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.content} behavior="padding">
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyBody}>发送首条消息后会锁定场景并冻结上下文。</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.list}
            data={messages}
            keyExtractor={item => item.id}
            renderItem={renderMessage}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            onScroll={handleListScroll}
            onContentSizeChange={handleContentSizeChange}
            scrollEventThrottle={16}
          />
        )}

        <View style={styles.chips}>
          <Pressable
            ref={sceneChipRef}
            onPress={openScenePopover}
            style={[styles.chip, locked && styles.chipLocked]}>
            <Text style={styles.chipLabel}>场景</Text>
            <Text style={styles.chipText} numberOfLines={1}>
              {sceneLabel}
            </Text>
          </Pressable>
          <Pressable ref={modelChipRef} onPress={openModelPopover} style={styles.chip}>
            <Text style={styles.chipLabel}>模型</Text>
            <Text style={styles.chipText} numberOfLines={1}>
              {configLabel}
            </Text>
          </Pressable>
        </View>

        <View style={styles.inputBar}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={session?.scene_id ? '描述你想生成的内容…' : '输入消息…'}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            multiline
            textAlignVertical="top"
            autoCorrect={false}
          />
          {streaming ? (
            <Pressable onPress={handleStop} style={[styles.sendButton, styles.stopButton]}>
              <Text style={[styles.sendLabel, styles.stopLabel]}>停止</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => {
                handleSend().catch(error => console.log('[Moxia] send failed', error));
              }}
              disabled={!input.trim()}
              accessibilityRole="button"
              accessibilityLabel="发送"
              style={[styles.sendButton, styles.sendIconButton, !input.trim() && styles.sendDisabled]}>
              <SendIcon color={colors.onAccent} size={20} />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      <CascadePopover
        visible={sceneAnchor !== null}
        roots={sceneRoots}
        onClose={() => setSceneAnchor(null)}
        bottom={sceneAnchor ? height - sceneAnchor.y + 6 : 0}
        right={
          sceneAnchor
            ? Math.max(spacing.lg, width - (sceneAnchor.x + sceneAnchor.w))
            : spacing.lg
        }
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

      <SessionSwitcherSheet
        visible={switcher}
        bookId={bookId}
        sceneNames={sceneNameById}
        activeSessionId={session?.id ?? null}
        onSelect={target => {
          handleSelectSession(target).catch(error =>
            console.log('[Moxia] session select failed', error),
          );
        }}
        onChanged={() => {
          refreshSession().catch(error => console.log('[Moxia] refresh session failed', error));
        }}
        onActiveDeleted={handleActiveDeleted}
        onClose={() => setSwitcher(false)}
      />

      <Modal
        visible={conflict !== null}
        transparent
        animationType="fade"
        onRequestClose={() => finishConflict('skip', false)}>
        <Pressable
          style={styles.conflictBackdrop}
          onPress={() => finishConflict('skip', false)}>
          <Pressable style={styles.conflictSheet} onPress={() => {}}>
            <Text style={styles.conflictTitle}>「{conflict?.title ?? ''}」已存在</Text>
            <Text style={styles.conflictBody}>分类：{conflict?.categoryName ?? ''}</Text>
            {[
              { label: '覆盖', policy: 'overwrite' as ConflictPolicy, all: false },
              { label: '另存为新卡片', policy: 'copy' as ConflictPolicy, all: false },
              { label: '跳过', policy: 'skip' as ConflictPolicy, all: false },
              { label: '全部覆盖', policy: 'overwrite' as ConflictPolicy, all: true },
              { label: '全部另存为新卡片', policy: 'copy' as ConflictPolicy, all: true },
              { label: '全部跳过', policy: 'skip' as ConflictPolicy, all: true },
            ].map(option => (
              <Pressable
                key={option.label}
                onPress={() => finishConflict(option.policy, option.all)}
                style={({ pressed }) => [styles.conflictOption, pressed && styles.conflictPressed]}>
                <Text style={styles.conflictOptionText}>{option.label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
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
  content: {
    flex: 1,
  },
  titleWrap: {
    flex: 1,
  },
  historyButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
  },
  addButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  addButtonText: {
    color: colors.onAccent,
    fontSize: fontSize.lg,
    fontWeight: '800',
    lineHeight: 20,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    maxWidth: '100%',
  },
  chipLocked: {
    backgroundColor: colors.surfaceAlt,
  },
  chipLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  chipText: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  emptyBody: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    textAlign: 'center',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  list: {
    flex: 1,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.surface,
  },
  sendButton: {
    height: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  sendIconButton: {
    width: 42,
    paddingHorizontal: 0,
    borderRadius: radius.md,
  },
  stopButton: {
    backgroundColor: colors.surfaceAlt,
  },
  sendDisabled: {
    opacity: 0.4,
  },
  sendLabel: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  stopLabel: {
    color: colors.text,
  },
  conflictBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  conflictSheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  conflictTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  conflictBody: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  conflictOption: {
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    alignItems: 'center',
  },
  conflictPressed: {
    opacity: 0.6,
  },
  conflictOptionText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
});
