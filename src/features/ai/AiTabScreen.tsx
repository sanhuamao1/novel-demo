import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputInstance,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageBubble } from '../../components/MessageBubble';
import { StageBar } from '../../components/StageBar';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { HistoryIcon } from '../../components/HistoryIcon';
import { BottomSheet } from '../../components/BottomSheet';
import { ModelPicker } from '../../components/ModelPicker';
import { ResetIcon } from '../../components/ResetIcon';
import { SendIcon } from '../../components/SendIcon';
import { ContentRefPicker } from '../../components/ContentRefPicker';
import { ContextRing } from '../../components/ContextRing';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import { listMessages } from '../../db/repos/aiMessages';
import {
  deleteOtherSessionsByCapability,
  deleteSessionsByCapability,
  findEmpty,
  getSession,
  listSessions,
  setModel,
  setUnread,
  updateSessionConfig,
} from '../../db/repos/aiSessions';
import { createPreset, listPresets } from '../../db/repos/presets';
import { listCategories } from '../../db/repos/categories';
import { listItemTitles } from '../../db/repos/items';
import { listTracesBySession } from '../../db/repos/aiTraces';
import { getLastUsedModel, setLastUsedModel } from '../../db/repos/settings';
import type {
  AiConfigRow,
  AiMessageRow,
  AiSessionRow,
  AiTraceRow,
  CategoryRow,
  PresetRow,
} from '../../db/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { chooseModel } from '../../lib/sceneModel';
import { providerOf } from '../../lib/aiProviders';
import { hydrateThinking, setThinking as setThinkingGlobal, useAiThinking } from '../../ai/thinkingStore';
import { modelContextWindow } from '../../lib/modelLimits';
import { estimateRequestTokens } from '../../lib/tokenEstimate';
import { protocolForOutput } from '../../ai/contextBuilder';
import { getCapability, listChatPickerCapabilities } from '../../lib/capabilities';
import { CAPABILITY, OUTPUT } from '../../lib/keys';
import {
  listContentRefCandidates,
  mergeContentRefs,
  refKey,
  serializeContentRefs,
  type ContentRef,
} from '../../lib/contentRefs';
import { parseTurnContext } from '../../lib/turnContext';
import type { ParsedCard } from '../../lib/cards';
import {
  adoptCardFromDraft,
  deriveStageProgress,
  nextEnabledIndex,
  stageDepsChanged,
  STAGES,
  STAGE_CAPABILITY_KEYS,
  type StageProgress,
} from '../../lib/stages';
import { refToneColor, type RefTone } from '../../lib/refTone';
import { parseSessionConfig } from '../../lib/sessionConfig';
import { formatAnswer, parseReply, questionAnswered, type ReplyQuestion } from '../../lib/reply';
import type { RootStackParamList, TabParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import {
  abort,
  openSession,
  openStageSession,
  send,
  setActiveSession,
  setSessionPreset,
  subscribe,
} from '../../ai/conversationStore';
import { SessionSwitcherSheet } from './SessionSwitcherSheet';import { getMode, hydrateMode, useAiTabMode } from '../../ai/aiTabModeStore';

async function pickInitialSession(
  bookId: string,
  excludeCapabilityKeys: string[],
): Promise<AiSessionRow> {
  const db = await getDb();
  const empty = await findEmpty(db, bookId, excludeCapabilityKeys);
  if (empty) {
    return empty;
  }
  const excluded = new Set(excludeCapabilityKeys);
  const sessions = (await listSessions(db, bookId)).filter(
    session => !excluded.has(session.capability_key),
  );
  if (sessions.length > 0) {
    return sessions[0];
  }
  return openSession(bookId);
}

export function AiTabScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<BottomTabNavigationProp<TabParamList, 'Ai'>>();
  const route = useRoute<RouteProp<TabParamList, 'Ai'>>();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const inputRef = useRef<TextInputInstance | null>(null);
  const listRef = useRef<FlatList<AiMessageRow>>(null);
  const presetChipRef = useRef<ComponentRef<typeof Pressable>>(null);
  /** True while the viewport is pinned to the bottom (so new content auto-follows). */
  const stickToBottomRef = useRef(true);
  /** Latest route params, read inside `load` without re-triggering it. */
  const paramsRef = useRef(route.params);
  paramsRef.current = route.params;

  const [session, setSession] = useState<AiSessionRow | null>(null);
  const [messages, setMessages] = useState<AiMessageRow[]>([]);
  const [tracesByMessage, setTracesByMessage] = useState<Map<string, AiTraceRow[]>>(
    new Map(),
  );
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [itemNameById, setItemNameById] = useState<Map<string, string>>(new Map());
  /** Card id → real category id; drafts with a cross-category id are new cards. */
  const [cardCategoryIdById, setCardCategoryIdById] = useState<Map<string, string>>(
    new Map(),
  );
  const [refLabels, setRefLabels] = useState<Map<string, string>>(new Map());
  const [refTones, setRefTones] = useState<Map<string, RefTone>>(new Map());
  /** This turn's `@` associations, shown as chips inside the input area. */
  const [pendingRefs, setPendingRefs] = useState<ContentRef[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [switcher, setSwitcher] = useState(false);
  const [presetSheet, setPresetSheet] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** Binding chosen while a conversation is already active (awaits confirm). */
  const [pendingBinding, setPendingBinding] = useState<{
    capabilityKey?: string;
    presetId?: string | null;
  } | null>(null);
  const [namingPreset, setNamingPreset] = useState(false);
  const [presetDraftName, setPresetDraftName] = useState('');
  const [presetDraftPrompt, setPresetDraftPrompt] = useState('');
  const [focusTick, setFocusTick] = useState(0);
  const [lastUsed, setLastUsed] = useState<{ configId: string; model: string } | null>(null);
  /** AI Tab view: `chat` (常规) or `stage` (导向), from the shared store. */
  const mode = useAiTabMode();
  /** Global thinking toggle (AI-Tab only; persisted). */
  const thinkingOn = useAiThinking();
  const [stageProgress, setStageProgress] = useState<StageProgress | null>(null);
  /** Which stage's conversation is being viewed (may differ from first-unfinished). */
  const [activeStageIndex, setActiveStageIndex] = useState(0);
  /** Mirrors `activeStageIndex` for use inside async callbacks. */
  const activeStageIndexRef = useRef(0);
  activeStageIndexRef.current = activeStageIndex;
  /** False until the stage mode has landed once; later focuses just refresh. */
  const stageInitializedRef = useRef(false);
  /** Stage whose existing conversation went stale; prompts to regenerate. */
  const [staleIndex, setStaleIndex] = useState<number | null>(null);
  /** Whether the reset confirmation is showing. */
  const [confirmReset, setConfirmReset] = useState(false);

  const loadMeta = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [nextConfigs, nextPresets, nextCategories, titles, last, candidates] =
      await Promise.all([
        listConfigs(db),
        listPresets(db, bookId),
        listCategories(db, bookId),
        listItemTitles(db, bookId),
        getLastUsedModel(db),
        listContentRefCandidates(db, bookId),
      ]);
    setConfigs(nextConfigs);
    setPresets(nextPresets);
    setCategories(nextCategories);
    setItemNameById(new Map(titles.map(item => [item.id, item.title])));
    setCardCategoryIdById(new Map(candidates.cards.map(card => [card.id, card.categoryId])));
    const labels = new Map<string, string>();
    // Tone (color) per ref, resolved live from the card's current placement so
    // the timeline reflects category changes without touching stored refs.
    const tones = new Map<string, RefTone>();
    for (const card of candidates.cards) {
      labels.set(`card:${card.id}`, card.title);
      tones.set(`card:${card.id}`, card.placement);
    }
    for (const template of candidates.templates) {
      labels.set(`template:${template.id}`, template.name);
      tones.set(`template:${template.id}`, 'template');
    }
    for (const chapter of candidates.chapters) {
      labels.set(`chapter:${chapter.id}`, chapter.title);
      tones.set(`chapter:${chapter.id}`, 'chapter');
    }
    setRefLabels(labels);
    setRefTones(tones);
    setLastUsed(last);
  }, [bookId]);

  /** Load persisted agent steps (reasoning / tool calls) grouped by message id. */
  const refreshTraces = useCallback(async (targetSessionId: string) => {
    try {
      const db = await getDb();
      const rows = await listTracesBySession(db, targetSessionId);
      const map = new Map<string, AiTraceRow[]>();
      for (const row of rows) {
        if (!row.message_id) {
          continue;
        }
        const list = map.get(row.message_id) ?? [];
        list.push(row);
        map.set(row.message_id, list);
      }
      setTracesByMessage(map);
    } catch (error) {
      console.log('[Moxia] load traces failed', error);
    }
  }, []);

  /**
   * Enter a 导向 stage. Each stage keeps a single (latest) conversation: older
   * ones of the same capability are pruned. An empty stage is prefilled with
   * its kickoff prompt and default associations but NOT auto-sent — the user
   * taps send. An existing conversation whose upstream cards changed asks
   * whether to reset.
   */
  const enterStage = useCallback(
    async (
      index: number,
      options: { forceNew?: boolean; refreshOnly?: boolean } = {},
    ) => {
      if (!bookId) {
        return;
      }
      const stage = STAGES[index] ?? null;
      const previous = activeStageIndexRef.current;
      setActiveStageIndex(index);
      setStaleIndex(null);
      if (!stage || !stage.capabilityKey) {
        setSession(null);
        setMessages([]);
        setStreaming(false);
        setPendingRefs([]);
        setInput('');
        return;
      }
      try {
        const db = await getDb();
        const target = await openStageSession(db, bookId, stage.capabilityKey, {
          forceNew: options.forceNew,
        });
        // Enforce "one conversation per stage": drop older ones.
        await deleteOtherSessionsByCapability(db, bookId, stage.capabilityKey, target.id);
        const rows = await listMessages(db, target.id);
        setSession(target);
        setMessages(rows);
        setStreaming(false);
        await setUnread(db, target.id, 0);
        await refreshTraces(target.id);
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));

        const config = parseSessionConfig(target.config_json);

        // Returning to the tab: keep the current input/tags untouched.
        if (options.refreshOnly) {
          return;
        }

        // Existing conversation + changed upstream cards → ask before resetting.
        if (!options.forceNew && target.turn_count > 0 && stage.kickoff) {
          const stale = await stageDepsChanged(db, bookId, stage.key, target.baseline_at);
          if (stale) {
            setStaleIndex(index);
            return;
          }
        }

        // Empty stage: prefill the prompt + initial associations, never auto-send.
        // Adopted cards are attached by `send()` from the session config, so the
        // input only ever holds this turn's explicit `@` tags.
        setPendingRefs(target.turn_count === 0 ? config.attachments : []);
        if (target.turn_count === 0) {
          setInput(stage.kickoff ?? '');
          requestAnimationFrame(() => inputRef.current?.focus());
        } else {
          setInput('');
        }
      } catch (error) {
        // Never fail silently: surface the real reason and undo the highlight.
        setActiveStageIndex(previous);
        toast.error(error instanceof Error ? error.message : '切换环节失败，请稍后重试。');
      }
    },
    [bookId, toast, refreshTraces],
  );

  const load = useCallback(async () => {
    if (!bookId) {
      setLoading(false);
      return;
    }
    const db = await getDb();

    // 导向 mode: always land on the first stage (作品·人物). Each stage is its own
    // session group; the user advances manually via the bar or the next-stage
    // button under an adopted draft.
    await hydrateMode();
    if (getMode() === 'stage') {
      const progress = await deriveStageProgress(db, bookId);
      setStageProgress(progress);
      await loadMeta();
      if (!stageInitializedRef.current) {
        stageInitializedRef.current = true;
        await enterStage(0);
      } else {
        // Returning to the tab (e.g. from a card detail page): keep the stage.
        await enterStage(activeStageIndexRef.current, { refreshOnly: true });
      }
      setLoading(false);
      stickToBottomRef.current = true;
      return;
    }

    setStageProgress(null);
    const presetId = route.params?.presetId ?? null;
    const capabilityKey = route.params?.capabilityKey ?? null;
    const categoryId = route.params?.categoryId ?? null;
    const cardMode = route.params?.mode ?? 'edit';
    const itemId = paramsRef.current?.itemId ?? null;
    let target: AiSessionRow;
    if (categoryId) {
      target = await openSession(bookId, {
        capabilityKey: CAPABILITY.card,
        categoryId,
        mode: cardMode,
      });
    } else if (presetId || capabilityKey) {
      target = await openSession(bookId, {
        capabilityKey: capabilityKey ?? undefined,
        presetId,
      });
    } else {
      target = await pickInitialSession(bookId, STAGE_CAPABILITY_KEYS);
      // The reused empty session may be bound to another mode's capability
      // (e.g. 导向's `idea`); reset it to plain chat before use.
      if (
        target.turn_count === 0 &&
        target.preset_id === null &&
        target.capability_key !== 'chat'
      ) {
        target = await setSessionPreset(db, target, { capabilityKey: 'chat' });
      }
    }
    const rows = await listMessages(db, target.id);

    // Tag the card the user opened the AI tab from (deduped). On an empty
    // session this is persisted so a params-clearing reload keeps it; on an
    // active session it only applies to this turn.
    const targetConfig = parseSessionConfig(target.config_json);
    const baseRefs = target.turn_count === 0 ? targetConfig.attachments : [];
    let pending = baseRefs;
    let resolved = target;
    if (itemId) {
      const cardRef: ContentRef = { kind: 'card', id: itemId };
      if (!baseRefs.some(ref => refKey(ref) === refKey(cardRef))) {
        pending = [...baseRefs, cardRef];
        if (target.turn_count === 0) {
          const updated = await updateSessionConfig(db, target.id, config => ({
            ...config,
            attachments: mergeContentRefs(config.attachments, [cardRef]),
          }));
          if (updated) {
            resolved = { ...target, config_json: updated.configJson };
          }
        }
      }
    }

    setSession(resolved);
    setMessages(rows);
    setStreaming(false);
    setPendingRefs(pending);
    await setUnread(db, target.id, 0);
    await refreshTraces(target.id);
    await loadMeta();
    setLoading(false);
    stickToBottomRef.current = true;
    if (presetId || capabilityKey || itemId || categoryId) {
      navigation.setParams({
        presetId: undefined,
        capabilityKey: undefined,
        itemId: undefined,
        categoryId: undefined,
        mode: undefined,
      });
    }
  }, [
    bookId,
    loadMeta,
    enterStage,
    refreshTraces,
    route.params?.presetId,
    route.params?.capabilityKey,
    route.params?.categoryId,
    route.params?.mode,
    navigation,
  ]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      hydrateThinking().catch(error => console.log('[Moxia] hydrate thinking failed', error));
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
      if (delta.status === 'streaming' && stickToBottomRef.current) {
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
      }
      if (delta.status !== 'streaming') {
        getDb()
          .then(db => Promise.all([getSession(db, sessionId), listMessages(db, sessionId)]))
          .then(([row, rows]) => {
            if (row) {
              setSession(row);
            }
            setMessages(rows);
            return refreshTraces(sessionId);
          })
          .catch(error => console.log('[Moxia] refresh session failed', error));
      }
    });
    return () => {
      unsubscribe();
    };
  }, [sessionId, focusTick, refreshTraces]);

  const config = useMemo(
    () => parseSessionConfig(session?.config_json),
    [session?.config_json],
  );

  const capability = useMemo(
    () => getCapability(session?.capability_key ?? 'chat'),
    [session?.capability_key],
  );

  const locked = useMemo(() => messages.some(message => message.role === 'user'), [messages]);

  // Cumulative card ids tagged anywhere up to each message. These are the only
  // cards the model may update; anything else it returns is treated as new.
  const allowedIdsByIndex = useMemo(() => {
    const out: Set<string>[] = [];
    let acc = new Set<string>();
    for (const message of messages) {
      if (message.role === 'user') {
        for (const ref of parseTurnContext(message.context_json).refs) {
          if (ref.kind === 'card') {
            acc.add(ref.id);
          }
        }
      }
      out.push(new Set(acc));
    }
    return out;
  }, [messages]);

  // Read-only `@` tags per message (labels from current data, id fallback).
  const turnTagsByIndex = useMemo(
    () =>
      messages.map(message => {
        if (message.role !== 'user') {
          return undefined;
        }
        const refs = parseTurnContext(message.context_json).refs;
        if (refs.length === 0) {
          return undefined;
        }
        return refs.map(ref => {
          const tone = refTones.get(refKey(ref));
          return {
            key: refKey(ref),
            label: refLabels.get(refKey(ref)) ?? ref.id,
            color: tone ? refToneColor(tone) : undefined,
          };
        });
      }),
    [messages, refLabels, refTones],
  );

  // Older cards replies are superseded by the latest one: dim + disable them.
  const supersededCardsIndices = useMemo(() => {
    const cardsIndices: number[] = [];
    messages.forEach((message, index) => {
      if (message.role !== 'assistant' || message.status === 'streaming') {
        return;
      }
      if (!message.content.trim()) {
        return;
      }
      if (parseReply(message.content).type === 'cards') {
        cardsIndices.push(index);
      }
    });
    if (cardsIndices.length <= 1) {
      return new Set<number>();
    }
    const last = cardsIndices[cardsIndices.length - 1];
    return new Set(cardsIndices.filter(index => index !== last));
  }, [messages]);

  const modelOverride = useMemo(() => {
    const base = capability?.model ?? {};
    return { ...base, ...(config.model ?? {}) };
  }, [capability?.model, config.model]);

  const modelChoice = useMemo(
    () =>
      chooseModel({
        configs,
        sceneModel: modelOverride,
        session: session
          ? { ai_config_id: session.ai_config_id, model: session.model }
          : null,
        lastUsed,
      }),
    [configs, modelOverride, session, lastUsed],
  );

  const currentConfig = useMemo(
    () => configs.find(item => item.id === modelChoice.configId) ?? null,
    [configs, modelChoice.configId],
  );

  /** Whether the resolved provider understands a thinking toggle at all. */
  const thinkingSupported = useMemo(
    () => (currentConfig ? providerOf(currentConfig).supportsThinking : false),
    [currentConfig],
  );

  const thinkingChip = thinkingSupported ? (
    <Pressable
      onPress={() => {
        setThinkingGlobal(!thinkingOn).catch(error =>
          console.log('[Moxia] toggle thinking failed', error),
        );
      }}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel="思考模式"
      style={[styles.thinkingChip, thinkingOn && styles.thinkingChipOn]}>
      <Text style={[styles.thinkingChipText, thinkingOn && styles.thinkingChipTextOn]}>
        思考{thinkingOn ? '开' : '关'}
      </Text>
    </Pressable>
  ) : null;

  const presetNameById = useMemo(
    () => new Map(presets.map(preset => [preset.id, preset.name])),
    [presets],
  );

  const currentModel = modelChoice.model;
  const presetLabel = session?.preset_id
    ? presetNameById.get(session.preset_id) ?? '预设'
    : capability?.name ?? '默认对话';

  // Approximate share of the model's context window the next request will use:
  // the (frozen) system prompt plus all history, with each user turn's `@`
  // snapshot re-attached — mirroring how `send()` assembles the request.
  const contextWindow = useMemo(() => modelContextWindow(currentModel), [currentModel]);
  const contextRatio = useMemo(() => {
    if (!contextWindow) {
      return 0;
    }
    const systemText =
      session?.system_snapshot ??
      [
        capability?.prompt ?? '',
        config.instruction,
        protocolForOutput(capability?.output ?? OUTPUT.auto) ?? '',
      ]
        .filter(part => part && part.trim())
        .join('\n\n');
    return Math.min(1, estimateRequestTokens(systemText, messages) / contextWindow);
  }, [contextWindow, session?.system_snapshot, capability?.prompt, capability?.output, config.instruction, messages]);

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
    async (raw: string, refs: ContentRef[]) => {
      if (!session || !bookId) {
        return;
      }
      const text = raw.trim();
      if (!text || streaming) {
        return;
      }
      try {
        await send(session, text, refs);
        const db = await getDb();
        const [rows, row] = await Promise.all([
          listMessages(db, session.id),
          getSession(db, session.id),
        ]);
        setMessages(rows);
        if (row) {
          setSession(row);
        }
        // Manual tags belong to a single turn; adopted cards are re-attached by
        // `send()` from the session config, so the chips reset completely.
        setPendingRefs([]);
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
    await submitText(text, pendingRefs);
  }, [input, pendingRefs, submitText]);

  const handleAnswerQuestion = useCallback(
    (question: ReplyQuestion, payload: Parameters<typeof formatAnswer>[1]) => {
      submitText(formatAnswer(question, payload), pendingRefs).catch(error =>
        console.log('[Moxia] answer question failed', error),
      );
    },
    [pendingRefs, submitText],
  );

  const handleRerollQuestion = useCallback(
    (question: ReplyQuestion) => {
      submitText(`换个方向，重新给「${question.topic}」这题的选项`, pendingRefs).catch(error =>
        console.log('[Moxia] reroll question failed', error),
      );
    },
    [pendingRefs, submitText],
  );

  const handleStop = useCallback(() => {
    if (session) {
      abort(session.id);
    }
  }, [session]);

  /** Reload after switching mode so each mode loads its own session. */
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      await load();
      setFocusTick(tick => tick + 1);
    } catch (error) {
      console.log('[Moxia] reload AI tab failed', error);
      setLoading(false);
    }
  }, [load]);

  // Switching the view (via the bottom AI tab) reloads that view's session.
  const prevModeRef = useRef(mode);
  useEffect(() => {
    if (prevModeRef.current === mode) {
      return;
    }
    prevModeRef.current = mode;
    setInput('');
    setPendingRefs([]);
    reload().catch(error => console.log('[Moxia] reload AI tab failed', error));
  }, [mode, reload]);

  const currentStage = stageProgress?.stages[activeStageIndex] ?? null;
  const stageReady = mode === 'stage' && !!currentStage && currentStage.enabled;

  /** Adopt a single card into this book and stay on this stage. */
  const handleAdoptCard = useCallback(
    async (messageId: string, card: ParsedCard, index: number) => {
      if (!bookId || !session) {
        return;
      }
      try {
        const db = await getDb();
        await adoptCardFromDraft(db, {
          bookId,
          sessionId: session.id,
          messageId,
          index,
          card,
        });
        toast.success('已采纳');
        // Refresh the session (turn/metadata) and stage progress after adopting.
        const fresh = await getSession(db, session.id);
        if (fresh) {
          setSession(current => (current && current.id === fresh.id ? fresh : current));
        }
        const [rows, progress] = await Promise.all([
          listMessages(db, session.id),
          deriveStageProgress(db, bookId),
        ]);
        setMessages(rows);
        setStageProgress(progress);
        await loadMeta();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '采纳失败，请稍后重试。');
      }
    },
    [bookId, session, toast, loadMeta],
  );

  /** Open a card's detail page (edit / preview / adopt). */
  const openCardDetail = useCallback(
    (messageId: string, index: number, isUpdate: boolean) => {
      if (!bookId) {
        return;
      }
      navigation
        .getParent<NativeStackNavigationProp<RootStackParamList>>()
        ?.navigate('CardDraftDetail', {
          messageId,
          index,
          mode: 'stage',
          bookId,
          update: isUpdate,
          sessionId: session?.id,
        });
    },
    [bookId, navigation, session?.id],
  );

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
      setPendingRefs([]);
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

  /** Reset a stage: drop its conversation(s), create a fresh one, refill the first user input. */
  const handleResetStage = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const stage = STAGES[activeStageIndexRef.current];
    if (!stage?.capabilityKey) {
      return;
    }
    try {
      if (session && streaming) {
        abort(session.id);
      }
      const db = await getDb();
      // Preserve the conversation's opening user input so resetting keeps it.
      const rows = session ? await listMessages(db, session.id) : [];
      const originInput =
        rows.find(message => message.role === 'user' && message.content.trim())?.content.trim() ?? '';
      await deleteSessionsByCapability(db, bookId, stage.capabilityKey);
      await enterStage(activeStageIndexRef.current, { forceNew: true });
      if (originInput) {
        setInput(originInput);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '重置环节失败，请稍后重试。');
    }
  }, [bookId, session, streaming, enterStage, toast]);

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
      setPendingRefs([]);
      stickToBottomRef.current = true;
      await setUnread(db, target.id, 0);
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
    } catch (error) {
      console.log('[Moxia] select session failed', error);
    }
  }, []);

  // `@` tags live for one turn. Before the first send we also persist them into
  // the session config so reloading keeps the initial tags; after that they are
  // per-turn only and reset once the turn is sent.
  const handlePendingRefsChange = useCallback(
    (refs: ContentRef[]) => {
      setPendingRefs(refs);
      if (!session || session.turn_count !== 0) {
        return;
      }
      getDb()
        .then(db =>
          updateSessionConfig(db, session.id, current => ({
            ...current,
            attachments: refs,
          })),
        )
        .then(updated => {
          if (updated) {
            setSession(current =>
              current && current.id === session.id
                ? { ...current, config_json: updated.configJson }
                : current,
            );
          }
        })
        .catch(error => console.log('[Moxia] update initial tags failed', error));
    },
    [session],
  );

  const removePendingRef = useCallback(
    (ref: ContentRef) => {
      handlePendingRefsChange(pendingRefs.filter(item => refKey(item) !== refKey(ref)));
    },
    [pendingRefs, handlePendingRefsChange],
  );

  const applyBinding = useCallback(
    async (options: { capabilityKey?: string; presetId?: string | null }) => {
      setPresetSheet(false);
      if (!session) {
        return;
      }
      // A started conversation keeps its frozen system; switching the
      // capability/preset opens a brand-new session instead. Confirm first.
      // Picking the current binding again is a no-op.
      if (locked) {
        const same = options.presetId !== undefined
          ? (session.preset_id ?? null) === options.presetId
          : (session.preset_id ?? null) === null &&
            session.capability_key === (options.capabilityKey ?? 'chat');
        if (!same) {
          setPendingBinding(options);
        }
        return;
      }
      try {
        const db = await getDb();
        const next = await setSessionPreset(db, session, options);
        setSession(next);
        // Selecting a capability / preset prefills its associations as @ tags.
        setPendingRefs(parseSessionConfig(next.config_json).attachments);
      } catch (error) {
        console.log('[Moxia] set binding failed', error);
      }
    },
    [session, locked],
  );

  /** Start a fresh session bound to the pending capability/preset. */
  const handleConfirmSwitch = useCallback(async () => {
    const options = pendingBinding;
    setPendingBinding(null);
    if (!bookId || !options) {
      return;
    }
    try {
      const target = await openSession(bookId, options);
      const db = await getDb();
      const rows = await listMessages(db, target.id);
      setSession(target);
      setMessages(rows);
      setStreaming(false);
      setInput('');
      setPendingRefs(parseSessionConfig(target.config_json).attachments);
      stickToBottomRef.current = true;
      await setUnread(db, target.id, 0);
      requestAnimationFrame(() => {
        listRef.current?.scrollToEnd({ animated: false });
        inputRef.current?.focus();
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '请稍后重试。');
    }
  }, [bookId, pendingBinding, toast]);

  const openSavePreset = useCallback(() => {
    setPresetDraftName(presetLabel === '默认对话' ? '新预设' : presetLabel);
    setPresetDraftPrompt(input.trim());
    setNamingPreset(true);
  }, [presetLabel, input]);

  const handleSavePreset = useCallback(
    async (name: string, extraPrompt: string) => {
      setNamingPreset(false);
      if (!bookId || !session) {
        return;
      }
      try {
        const db = await getDb();
        const current = parseSessionConfig(session.config_json);
        // Self-contained preset: freeze the effective prompt (capability + extra)
        // and the actually-used model, and detach from any capability.
        const effectivePrompt = [capability?.prompt, current.instruction, extraPrompt]
          .filter(part => part && part.trim())
          .join('\n\n');
        const modelJson =
          modelChoice.configId && modelChoice.model
            ? JSON.stringify({ configId: modelChoice.configId, model: modelChoice.model })
            : '{}';
        await createPreset(db, {
          bookId,
          name,
          capabilityKey: 'chat',
          instruction: effectivePrompt,
          attachmentsJson: serializeContentRefs(current.attachments),
          modelJson,
        });
        await loadMeta();
        toast.success('已保存为预设');
      } catch (error) {
        console.log('[Moxia] save preset failed', error);
        toast.error('保存预设失败，请稍后重试。');
      }
    },
    [bookId, session, capability?.prompt, modelChoice.configId, modelChoice.model, loadMeta, toast],
  );

  const handleModelSelect = useCallback(
    async (configId: string, model: string) => {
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

  // Always tappable: on a started conversation, picking a different
  // capability/preset prompts to start a new session (see `applyBinding`).
  const openPresetPicker = useCallback(() => {
    setPresetSheet(true);
  }, []);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const distance = contentSize.height - contentOffset.y - layoutMeasurement.height;
      stickToBottomRef.current = distance < 40;
    },
    [],
  );

  const handleContentSizeChange = useCallback(() => {
    if (stickToBottomRef.current) {
      listRef.current?.scrollToEnd({ animated: false });
    }
  }, []);

  // 导向: when landing on a stage (e.g. navigating in from another tab, or
  // returning from a card detail page), always end up at the latest message.
  // The FlatList remounts after `loading` clears; a stray top-anchored scroll
  // event can flip `stickToBottom` before the content-size scroll runs, so we
  // re-assert bottom after layout settles.
  useEffect(() => {
    if (mode !== 'stage' || loading || messages.length === 0) {
      return;
    }
    stickToBottomRef.current = true;
    const scroll = () => listRef.current?.scrollToEnd({ animated: false });
    const timer = setTimeout(scroll, 30);
    return () => clearTimeout(timer);
  }, [mode, loading, sessionId, messages.length]);

  const renderMessage = useCallback(
    ({ item, index }: { item: AiMessageRow; index: number }) => {
      const isStage = mode === 'stage';
      const next = isStage ? nextEnabledIndex(activeStageIndex) : null;
      return (
        <MessageBubble
          role={item.role}
          content={item.content}
          status={item.status}
          metaJson={item.meta_json}
          itemNameById={itemNameById}
          categories={categories}
          allowedCardIds={allowedIdsByIndex[index]}
          cardCategoryIdById={cardCategoryIdById}
          turnTags={turnTagsByIndex[index]}
          traces={tracesByMessage.get(item.id)}
          onAdoptCard={(card, cardIndex) => {
            handleAdoptCard(item.id, card, cardIndex).catch(error =>
              console.log('[Moxia] adopt card failed', error),
            );
          }}
          onOpenCard={(cardIndex, isUpdate) => openCardDetail(item.id, cardIndex, isUpdate)}
          dimmed={supersededCardsIndices.has(index)}
          nextStage={
            isStage && next !== null
              ? {
                  label: `下一阶段：${STAGES[next].label}`,
                  onPress: () => {
                    enterStage(next).catch(error =>
                      console.log('[Moxia] next stage failed', error),
                    );
                  },
                }
              : undefined
          }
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
      mode,
      activeStageIndex,
      enterStage,
      itemNameById,
      categories,
      allowedIdsByIndex,
      cardCategoryIdById,
      turnTagsByIndex,
      tracesByMessage,
      supersededCardsIndices,
      handleAdoptCard,
      openCardDetail,
      messages,
      handleAnswerQuestion,
      handleRerollQuestion,
    ],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      {mode === 'chat' ? (
        <View style={styles.header}>
          <Pressable onPress={() => setSwitcher(true)} hitSlop={10} style={styles.historyButton}>
            <HistoryIcon color={colors.textMuted} />
          </Pressable>
          <Pressable style={styles.titleWrap} onPress={() => setSwitcher(true)} hitSlop={6}>
            <Text style={styles.title} numberOfLines={1}>
              {session?.title ?? 'AI'}
            </Text>
          </Pressable>
          {contextWindow ? <ContextRing ratio={contextRatio} /> : null}
          <Pressable
            onPress={() => {
              handleNewSession().catch(error => console.log('[Moxia] new session failed', error));
            }}
            hitSlop={10}
            style={styles.addButton}>
            <Text style={styles.addButtonText}>＋</Text>
          </Pressable>
        </View>
      ) : null}

      {mode === 'stage' && stageProgress ? (
        <View style={styles.stageBarWrap}>
          <View style={styles.stageBarInner}>
            <StageBar
              stages={stageProgress.stages}
              currentIndex={stageProgress.currentIndex}
              activeIndex={activeStageIndex}
              onSelect={index => {
                enterStage(index).catch(error =>
                  console.log('[Moxia] switch stage failed', error),
                );
              }}
            />
          </View>
          {stageReady && currentStage ? (
            <Pressable
              onPress={() => setConfirmReset(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="重置本环节"
              style={styles.stageReset}>
              <ResetIcon color={colors.textMuted} size={18} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <KeyboardAvoidingView style={styles.content} behavior="padding">
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : mode === 'stage' && !stageReady ? (
          <View style={styles.center}>
            <Text style={styles.emptyBody}>
              {currentStage ? '该环节尚未接通。' : '全部环节已完成。'}
            </Text>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyBody}>
              {mode === 'stage'
                ? `描述你的想法，或直接输入，开始${currentStage?.title ?? '生成'}。`
                : '选择预设或直接输入消息开始对话。'}
            </Text>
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

        {mode === 'chat' ? (
          <View style={styles.chips}>
            <Pressable
              ref={presetChipRef}
              onPress={openPresetPicker}
              style={styles.chip}>
              <Text style={styles.chipLabel}>能力/预设</Text>
              <Text style={styles.chipText} numberOfLines={1}>
                {presetLabel}
              </Text>
            </Pressable>
            <ModelPicker
              configs={configs}
              configId={currentConfig?.id}
              model={currentModel}
              open="up"
              onSelect={(configId, model) => {
                handleModelSelect(configId, model).catch(error =>
                  console.log('[Moxia] model select failed', error),
                );
              }}
              onEmpty={() => toast.info('请先在设置 · AI 配置里添加模型。')}
            />
            {thinkingChip}
          </View>
        ) : stageReady ? (
          <View style={styles.chips}>
            <ModelPicker
              configs={configs}
              configId={currentConfig?.id}
              model={currentModel}
              open="up"
              onSelect={(configId, model) => {
                handleModelSelect(configId, model).catch(error =>
                  console.log('[Moxia] model select failed', error),
                );
              }}
              onEmpty={() => toast.info('请先在设置 · AI 配置里添加模型。')}
            />
            {thinkingChip}
          </View>
        ) : null}

        {mode === 'chat' || stageReady ? (
        <View style={styles.composer}>
          <View style={styles.composerTags}>
            <Pressable
              onPress={() => setPickerOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="关联内容"
              style={styles.atButton}>
              <Text style={styles.atButtonText}>@</Text>
            </Pressable>
            {pendingRefs.map(ref => {
              const tone = refTones.get(refKey(ref));
              const color = tone ? refToneColor(tone) : colors.textMuted;
              return (
                <View
                  key={refKey(ref)}
                  style={[
                    styles.turnChip,
                    { borderColor: `${color}73`, backgroundColor: `${color}1f` },
                  ]}>
                  <Text style={[styles.turnChipText, { color }]} numberOfLines={1}>
                    @{refLabels.get(refKey(ref)) ?? ref.id}
                  </Text>
                  <Pressable
                    onPress={() => removePendingRef(ref)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="移除关联"
                    style={styles.turnChipRemove}>
                    <Text style={styles.turnChipRemoveText}>×</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <View style={styles.composerInputRow}>
            <TextInput
              ref={inputRef}
              style={styles.composerInput}
              value={input}
              onChangeText={setInput}
              placeholder={session?.capability_key && session.capability_key !== 'chat' ? '描述你想生成的内容…' : '输入消息…'}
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
        </View>
        ) : null}
      </KeyboardAvoidingView>

      <BottomSheet
        visible={presetSheet}
        onClose={() => setPresetSheet(false)}
        handle
        style={styles.presetSheet}>
        <Text style={styles.presetTitle}>选择能力 / 预设</Text>
            <ScrollView style={styles.presetList}>
              <Text style={styles.presetSection}>能力</Text>
              <View style={styles.presetGrid}>
                {listChatPickerCapabilities().map(item => {
                  const active =
                    !session?.preset_id && (session?.capability_key ?? 'chat') === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => {
                        applyBinding({ capabilityKey: item.key }).catch(error =>
                          console.log('[Moxia] set capability failed', error),
                        );
                      }}
                      style={[styles.gridCell, active && styles.gridCellActive]}>
                      <Text
                        style={[styles.gridCellText, active && styles.gridCellTextActive]}
                        numberOfLines={1}>
                        {item.name}
                      </Text>
                      {active ? <Text style={styles.gridCheck}>✓</Text> : null}
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.presetSection}>预设</Text>
              {presets.length === 0 ? (
                <Text style={styles.presetEmpty}>还没有预设</Text>
              ) : (
                <View style={styles.presetGrid}>
                  {presets.map(preset => {
                    const active = session?.preset_id === preset.id;
                    return (
                      <Pressable
                        key={preset.id}
                        onPress={() => {
                          applyBinding({ presetId: preset.id }).catch(error =>
                            console.log('[Moxia] set preset failed', error),
                          );
                        }}
                        style={[styles.gridCell, active && styles.gridCellActive]}>
                        <Text
                          style={[styles.gridCellText, active && styles.gridCellTextActive]}
                          numberOfLines={1}>
                          {preset.name}
                        </Text>
                        {active ? <Text style={styles.gridCheck}>✓</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </ScrollView>
            <Pressable onPress={openSavePreset} style={styles.savePresetButton}>
              <Text style={styles.savePresetText}>保存当前为预设</Text>
            </Pressable>
      </BottomSheet>

      {bookId ? (
        <ContentRefPicker
          visible={pickerOpen}
          bookId={bookId}
          value={pendingRefs}
          onChange={handlePendingRefsChange}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}

      <Modal
        visible={namingPreset}
        transparent
        animationType="fade"
        onRequestClose={() => setNamingPreset(false)}>
        <View style={styles.saveBackdrop}>
          <View style={styles.saveCard}>
            <Text style={styles.saveTitle}>保存为预设</Text>
            <Text style={styles.saveLabel}>名称</Text>
            <TextInput
              value={presetDraftName}
              onChangeText={setPresetDraftName}
              placeholder="预设名称"
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.accent}
              style={styles.saveInput}
            />
            <Text style={styles.saveLabel}>提示词（可选）</Text>
            <TextInput
              value={presetDraftPrompt}
              onChangeText={setPresetDraftPrompt}
              placeholder="可留空；保存后每次用预设直接写任务即可"
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.accent}
              multiline
              textAlignVertical="top"
              style={[styles.saveInput, styles.saveTextarea]}
            />
            <View style={styles.saveActions}>
              <Pressable
                onPress={() => setNamingPreset(false)}
                style={[styles.saveAction, styles.saveCancel]}>
                <Text style={styles.saveCancelText}>取消</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const name = presetDraftName.trim();
                  if (!name) {
                    toast.info('预设名称不能为空。');
                    return;
                  }
                  handleSavePreset(name, presetDraftPrompt).catch(error =>
                    console.log('[Moxia] save preset failed', error),
                  );
                }}
                style={[styles.saveAction, styles.saveConfirm]}>
                <Text style={styles.saveConfirmText}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmDialog
        visible={pendingBinding !== null}
        title="新建会话？"
        message="切换能力或预设会新建一个会话，当前对话会保留在会话列表中。"
        confirmLabel="新建并切换"
        onConfirm={() => {
          handleConfirmSwitch().catch(error =>
            console.log('[Moxia] switch session failed', error),
          );
        }}
        onCancel={() => setPendingBinding(null)}
      />

      <ConfirmDialog
        visible={staleIndex !== null}
        title="上游内容已更新"
        message="本环节的上游卡片发生变化，是否重置本环节并按最新上游重新填入提示词？取消则继续查看当前对话。"
        confirmLabel="重置并填入"
        destructive
        onConfirm={() => {
          const index = staleIndex;
          setStaleIndex(null);
          if (index !== null) {
            enterStage(index, { forceNew: true }).catch(error =>
              console.log('[Moxia] reset stage failed', error),
            );
          }
        }}
        onCancel={() => setStaleIndex(null)}
      />

      <ConfirmDialog
        visible={confirmReset}
        title="重置本环节？"
        message="将删除本环节当前对话，并重新填入原始输入与关联内容。"
        confirmLabel="重置"
        destructive
        onConfirm={() => {
          setConfirmReset(false);
          handleResetStage().catch(error =>
            console.log('[Moxia] reset stage failed', error),
          );
        }}
        onCancel={() => setConfirmReset(false)}
      />

      <SessionSwitcherSheet
        visible={switcher}
        bookId={bookId}
        excludeCapabilityKeys={STAGE_CAPABILITY_KEYS}
        presetNames={presetNameById}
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
  stageBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  stageBarInner: {
    flex: 1,
  },
  stageReset: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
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
  thinkingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: 'transparent',
  },
  thinkingChipOn: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  thinkingChipText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  thinkingChipTextOn: {
    color: colors.accent,
  },
  composer: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    borderWidth: 1.5,
    borderColor: 'rgba(148,163,184,0.45)',
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  composerTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  composerInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  turnChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: 220,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.45)',
    backgroundColor: 'rgba(56,189,248,0.12)',
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  turnChipText: {
    flexShrink: 1,
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  turnChipRemove: {
    paddingHorizontal: spacing.xs,
  },
  turnChipRemoveText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    fontWeight: '800',
    lineHeight: 16,
  },
  atButton: {
    minWidth: 28,
    height: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  atButtonText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '800',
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
  composerInput: {
    flex: 1,
    maxHeight: 144,
    minHeight: 64,
    paddingHorizontal: 0,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  sendButton: {
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  sendIconButton: {
    width: 36,
    paddingHorizontal: 0,
    borderRadius: radius.sm,
  },
  stopButton: {
    paddingHorizontal: spacing.sm,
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
  presetSheet: {
    maxHeight: '70%',
  },
  presetTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
    paddingVertical: spacing.sm,
  },
  presetList: {
    flexGrow: 0,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  gridCell: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '48%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  gridCellActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  gridCellText: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  gridCellTextActive: {
    color: colors.accent,
  },
  gridCheck: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
    marginLeft: spacing.xs,
  },
  savePresetButton: {
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  savePresetText: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  presetSection: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  presetEmpty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    paddingVertical: spacing.sm,
  },
  saveBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  saveCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  saveTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
    marginBottom: spacing.md,
  },
  saveLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  saveInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.bg,
  },
  saveTextarea: {
    minHeight: 96,
  },
  saveActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  saveAction: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCancel: {
    backgroundColor: colors.surfaceAlt,
  },
  saveCancelText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  saveConfirm: {
    backgroundColor: colors.accent,
  },
  saveConfirmText: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
});
