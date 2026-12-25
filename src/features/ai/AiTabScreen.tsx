import { CreationGuide } from '../creation/CreationGuide';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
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
import { ActionSheet } from '../../components/ActionSheet';
import type { SessionReadScope } from '../../ai/agent/session/sessionConfig';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { HistoryIcon } from '../../components/HistoryIcon';
import { IdeaSeedsPanel } from '../../components/IdeaSeedsPanel';
import { ModelPicker } from '../../components/ModelPicker';
import { ResetIcon } from '../../components/ResetIcon';
import { SendIcon } from '../../components/SendIcon';
import { ContentRefPicker } from '../../components/ContentRefPicker';
import { ContextRing } from '../../components/ContextRing';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { listConfigs } from '../../db/repos/aiConfigs';
import { listMessages } from '../../db/repos/aiMessages';
import { getChapter } from '../../db/repos/chapters';
import {
  deleteSessionsByStage,
  getSession,
  setModel,
  setUnread,
  updateSessionConfig,
} from '../../db/repos/aiSessions';
import { listPresets } from '../../db/repos/presets';
import { listCategories } from '../../db/repos/categories';
import { listTracesBySession } from '../../db/repos/aiTraces';
import {
  getAiTabStage,
  getLastUsedModel,
  setAiTabStage,
  setLastUsedModel,
} from '../../db/repos/settings';
import type {
  AiConfigRow,
  AiMessageRow,
  AiSessionRow,
  AiTraceRow,
  CategoryRow,
  PresetRow,
} from '../../db/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { chooseModel } from '../../ai';
import { providerOf } from '../../ai';
import { hydrateThinking, setThinking as setThinkingGlobal, useAiThinking } from '../../ai';
import { modelContextWindow } from '../../ai';
import { estimateRequestTokens } from '../../ai';
import { getCapability } from '../../ai';
import {
  listContentRefCandidates,
  mergeContentRefs,
  refKey,
  type ContentRef,
} from '../../lib/contentRefs';
import { parseTurnContext } from '../../ai';
import type { ParsedCard } from '../../lib/cards';
import {
  adoptCardFromDraft,
  deriveStageProgress,
  nextEnabledIndex,
  resolveLandingView,
  stageDepsChanged,
  STAGES,
  type StageProgress,
} from '../creation/stageService';
import { useIdeaSeeds } from '../../hooks/useIdeaSeeds';
import { refToneColor, type RefTone } from '../../lib/refTone';
import { parseSessionConfig } from '../../ai';
import { formatAnswer, type ReplyQuestion } from '../../lib/question';
import { readMessageMeta } from '../../lib/messageMeta';
import type { RootStackParamList, TabParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import {
  abort,
  openSession,
  openStageSession,
  send,
  setActiveSession,
  subscribe,
  type LiveStreamState,
} from '../../ai';
import { SessionSwitcherSheet } from './SessionSwitcherSheet';
import { ViewPicker } from './ViewPicker';

const keyExtractor = (item: AiMessageRow) => item.id;

type QuestionContext = { answered: boolean; answerText?: string };

type MessageRowProps = {
  onReviewConnections?: (messageId: string) => void;
  item: AiMessageRow;
  categories: CategoryRow[];
  cardCategoryIdById: Map<string, string>;
  turnTags?: { key: string; label: string; color?: string }[];
  traces?: AiTraceRow[];
  live?: LiveStreamState;
  dimmed: boolean;
  nextStage?: { label: string; onPress: () => void };
  questionAnswered: boolean;
  questionAnswerText?: string;
  onAdoptCard: (messageId: string, card: ParsedCard, index: number) => Promise<void>;
  onOpenCard: (messageId: string, index: number, isUpdate: boolean) => void;
  onAnswerQuestion: (
    question: ReplyQuestion,
    payload: Parameters<typeof formatAnswer>[1],
  ) => void;
  onReroll: (question: ReplyQuestion) => void;
};

const MessageRowView = memo(function MessageRow({
  item,
  onReviewConnections,
  categories,
  cardCategoryIdById,
  turnTags,
  traces,
  live,
  dimmed,
  nextStage,
  questionAnswered,
  questionAnswerText,
  onAdoptCard,
  onOpenCard,
  onAnswerQuestion,
  onReroll,
}: MessageRowProps) {
  const messageId = item.id;
  const handleAdoptCard = useCallback(
    (card: ParsedCard, cardIndex: number) => {
      onAdoptCard(messageId, card, cardIndex).catch(error =>
        console.log('[Moxia] adopt card failed', error),
      );
    },
    [messageId, onAdoptCard],
  );
  const handleOpenCard = useCallback(
    (cardIndex: number, isUpdate: boolean) => onOpenCard(messageId, cardIndex, isUpdate),
    [messageId, onOpenCard],
  );
  return (
    <MessageBubble
      role={item.role}
      content={item.content}
      status={item.status}
      metaJson={item.meta_json}
      categories={categories}
      cardCategoryIdById={cardCategoryIdById}
      turnTags={turnTags}
      traces={traces}
      live={live}
      onAdoptCard={handleAdoptCard}
      onOpenCard={handleOpenCard}
      onReviewConnections={onReviewConnections ? () => onReviewConnections(messageId) : undefined}
      dimmed={dimmed}
      nextStage={nextStage}
      questionAnswered={questionAnswered}
      questionAnswerText={questionAnswerText}
      onAnswerQuestion={onAnswerQuestion}
      onReroll={onReroll}
    />
  );
});

export function AiTabScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<BottomTabNavigationProp<TabParamList, 'Ai'>>();
  const route = useRoute<RouteProp<TabParamList, 'Ai'>>();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const inputRef = useRef<TextInputInstance | null>(null);
  const listRef = useRef<FlatList<AiMessageRow>>(null);
  /** True while the viewport is pinned to the bottom (so new content auto-follows). */
  const stickToBottomRef = useRef(true);
  const scrollRafRef = useRef<number | null>(null);
  const scheduleScrollToBottom = useCallback((animated = false) => {
    if (scrollRafRef.current !== null) {
      return;
    }
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      listRef.current?.scrollToEnd({ animated });
    });
  }, []);
  /** Latest route params, read inside `load` without re-triggering it. */
  const paramsRef = useRef(route.params);
  paramsRef.current = route.params;

  const [session, setSession] = useState<AiSessionRow | null>(null);
  const [messages, setMessages] = useState<AiMessageRow[]>([]);
  const [tracesByMessage, setTracesByMessage] = useState<Map<string, AiTraceRow[]>>(
    new Map(),
  );
  /** Live streaming state per message (steps / reasoning / text / skeleton). */
  const [liveByMessage, setLiveByMessage] = useState<Map<string, LiveStreamState>>(
    new Map(),
  );
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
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
  const [loadError, setLoadError] = useState('');
  const [switcher, setSwitcher] = useState(false);
  const [scopePicker, setScopePicker] = useState(false);
  const [scopeSourcesOpen, setScopeSourcesOpen] = useState(false);
  const [scopeChapterTitle, setScopeChapterTitle] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const [lastUsed, setLastUsed] = useState<{ configId: string; model: string } | null>(null);
  /** Global thinking toggle (AI-Tab only; persisted). */
  const thinkingOn = useAiThinking();
  const [stageProgress, setStageProgress] = useState<StageProgress | null>(null);
  /** Selected view: 0 = default chat; 1.. = STAGES[view - 1]. */
  const [activeView, setActiveView] = useState(0);
  /** Mirrors `activeView` for use inside async callbacks. */
  const activeViewRef = useRef(0);
  activeViewRef.current = activeView;
  /** False until the view has landed once; later focuses just refresh. */
  const viewInitializedRef = useRef(false);
  /** Stage whose existing conversation went stale; prompts to regenerate. */
  const [staleIndex, setStaleIndex] = useState<number | null>(null);
  /** Whether the reset confirmation is showing. */
  const [confirmReset, setConfirmReset] = useState(false);

  const stageIndex = activeView - 1;
  const currentStage = stageIndex >= 0 ? stageProgress?.stages[stageIndex] ?? null : null;
  const mode: 'chat' | 'stage' = stageIndex >= 0 ? 'stage' : 'chat';
  const stageReady = mode === 'stage' && !!currentStage && currentStage.enabled;
  const isIdeaStage = stageReady && currentStage?.key === 'idea';
  const ideaSeedsRequestedRef = useRef(false);

  const loadMeta = useCallback(async () => {
    if (!bookId) {
      return;
    }
    const db = await getDb();
    const [nextConfigs, nextPresets, nextCategories, last, candidates] =
      await Promise.all([
        listConfigs(db),
        listPresets(db, bookId),
        listCategories(db, bookId),
        getLastUsedModel(db),
        listContentRefCandidates(db, bookId),
      ]);
    setConfigs(nextConfigs);
    setPresets(nextPresets);
    setCategories(nextCategories);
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
  const performSelectView = useCallback(
    async (
      viewIndex: number,
      options: {
        forceNew?: boolean;
        readScope?: SessionReadScope;
        refreshOnly?: boolean;
        /** Send this text into the target session right after switching. */
        autoSend?: string;
        autoRefs?: ContentRef[];
      } = {},
    ): Promise<AiSessionRow | null> => {
      if (!bookId) {
        return null;
      }
      const sIndex = viewIndex - 1;
      const stage = sIndex >= 0 ? STAGES[sIndex] ?? null : null;
      const previous = activeViewRef.current;
      setActiveView(viewIndex);
      setStaleIndex(null);
      if (stage && !stage.enabled) {
        setActiveView(previous);
        return null;
      }
      try {
        const db = await getDb();
        let target: AiSessionRow;
        if (!stage) {
          target = await openSession(bookId, { forceNew: options.forceNew, readScope: options.readScope });
        } else {
          target = await openStageSession(db, bookId, stage.key, {
            forceNew: options.forceNew,
          });
        }
        const rows = await listMessages(db, target.id);
        setSession(target);
        setMessages(rows);
        setStreaming(false);
        await setUnread(db, target.id, 0);
        await refreshTraces(target.id);
        await setAiTabStage(db, bookId, stage ? stage.key : '');
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));

        // Returning to the tab: keep the current input/tags untouched.
        if (options.refreshOnly) {
          return target;
        }

        const config = parseSessionConfig(target.config_json);

        // Existing conversation + changed upstream cards → ask before resetting.
        if (stage && !options.forceNew && target.turn_count > 0 && stage.kickoff) {
          const stale = await stageDepsChanged(db, bookId, stage.key, target.baseline_at);
          if (stale) {
            setStaleIndex(sIndex);
          }
        }

        setPendingRefs(target.turn_count === 0 ? config.attachments : []);
        if (target.turn_count === 0) {
          setInput(stage?.kickoff ?? '');
          if (!stage) requestAnimationFrame(() => inputRef.current?.focus());
        } else {
          setInput('');
        }

        const autoText = options.autoSend?.trim();
        if (autoText) {
          Keyboard.dismiss();
          setInput('');
          setPendingRefs([]);
          await send(target, autoText, options.autoRefs ?? []);
          const [nextRows, nextRow] = await Promise.all([
            listMessages(db, target.id),
            getSession(db, target.id),
          ]);
          if (nextRow) {
            setSession(nextRow);
          }
          setMessages(nextRows);
          setStreaming(true);
          requestAnimationFrame(() => {
            stickToBottomRef.current = true;
            listRef.current?.scrollToEnd({ animated: true });
          });
        }
        return target;
      } catch (error) {
        setActiveView(previous);
        toast.error(error instanceof Error ? error.message : '切换环节失败，请稍后重试。');
        return null;
      }
    },
    [bookId, toast, refreshTraces],
  );

  // Serialize navigation and discard superseded queued selections.
  const selectionQueue = useRef<Promise<unknown>>(Promise.resolve());
  const selectionVersion = useRef(0);
  const selectView = useCallback((...args: Parameters<typeof performSelectView>) => {
    const version = ++selectionVersion.current;
    const task = selectionQueue.current.catch(() => {}).then(() =>
      version === selectionVersion.current ? performSelectView(...args) : null);
    selectionQueue.current = task;
    return task;
  }, [performSelectView]);

  const load = useCallback(async () => {
    if (!bookId) {
      setLoading(false);
      return;
    }
    const db = await getDb();
    const progress = await deriveStageProgress(db, bookId);
    setStageProgress(progress);
    await loadMeta();

    const itemId = paramsRef.current?.itemId ?? null;
    const prefill = paramsRef.current?.prefill ?? null;
    const readScope = paramsRef.current?.readScope;

    let view: number;
    let refreshOnly = false;
    // Arriving from a card/category (prefill or itemId) always lands on 对话 and
    // starts a fresh conversation, regardless of the previously active view.
    const forceNew = !!(prefill || itemId);
    if (prefill || itemId || readScope) {
      viewInitializedRef.current = true;
      view = 0;
    } else if (viewInitializedRef.current) {
      const activeStage =
        activeViewRef.current > 0 ? STAGES[activeViewRef.current - 1] ?? null : null;
      const workDone = progress.stages.find(stage => stage.key === 'work')?.done ?? false;
      // Landed on 灵感 while the work card already exists (e.g. created in the
      // 设定 tab): move on to the next stage instead of staying on 灵感.
      if (activeStage?.key === 'idea' && workDone) {
        view = resolveLandingView(progress, '');
      } else {
        view = activeViewRef.current;
        refreshOnly = true;
      }
    } else {
      viewInitializedRef.current = true;
      const savedKey = await getAiTabStage(db, bookId);
      view = resolveLandingView(progress, savedKey);
    }

    const current = await selectView(view, { refreshOnly, forceNew, readScope });

    // Apply one-shot route params (pre-filled prompt / @-tagged card).
    if (current && (prefill || itemId)) {
      const cfg = parseSessionConfig(current.config_json);
      let pending = current.turn_count === 0 ? cfg.attachments : [];
      if (itemId) {
        const cardRef: ContentRef = { kind: 'card', id: itemId };
        if (!pending.some(ref => refKey(ref) === refKey(cardRef))) {
          pending = [...pending, cardRef];
          if (current.turn_count === 0) {
            const updated = await updateSessionConfig(db, current.id, config => ({
              ...config,
              attachments: mergeContentRefs(config.attachments, [cardRef]),
            }));
            if (updated) {
              setSession({ ...current, config_json: updated.configJson });
            }
          }
        }
      }
      setPendingRefs(pending);
      if (prefill) {
        setInput(prefill);
      }
    }
    if (prefill || itemId || readScope) {
      navigation.setParams({ prefill: undefined, itemId: undefined, readScope: undefined });
    }

    setLoading(false);
    stickToBottomRef.current = true;
  }, [bookId, loadMeta, selectView, navigation]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      setLoadError('');
      hydrateThinking().catch(error => console.log('[Moxia] hydrate thinking failed', error));
      load().catch(error => {
        console.log('[Moxia] load AI tab failed', error);
        setLoadError(error instanceof Error ? error.message : '导向资料加载失败。');
        setLoading(false);
      });
      setFocusTick(tick => tick + 1);
      return () => {
        setActiveSession(null);
      };
    }, [load]),
  );

  const sessionId = session?.id ?? null;
  const currentSessionId = useRef<string | null>(null);
  currentSessionId.current = sessionId;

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
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!sessionId) {
      return;
    }
    setActiveSession(sessionId);
    let alive = true;
    const unsubscribe = subscribe(sessionId, delta => {
      if (!alive) return;
      if (delta.status === 'streaming') {
        // Streaming only touches the live map; `messages` (and every memo
        // derived from it) stays stable until the turn finishes.
        setLiveByMessage(previous => {
          const next = new Map(previous);
          if (delta.live) {
            next.set(delta.messageId, delta.live);
          } else {
            next.delete(delta.messageId);
          }
          return next;
        });
        setStreaming(true);
        if (stickToBottomRef.current) {
          scheduleScrollToBottom(false);
        }
        return;
      }
      setStreaming(false);
      setLiveByMessage(previous => {
        if (!previous.has(delta.messageId)) {
          return previous;
        }
        const next = new Map(previous);
        next.delete(delta.messageId);
        return next;
      });
      // Apply the final delta once, then reload persisted meta/traces.
      setMessages(previous => {
        const index = previous.findIndex(message => message.id === delta.messageId);
        if (index === -1) {
          return previous;
        }
        const next = previous.slice();
        next[index] = { ...next[index], content: delta.content, status: delta.status };
        return next;
      });
      getDb()
        .then(db => Promise.all([getSession(db, sessionId), listMessages(db, sessionId)]))
        .then(([row, rows]) => {
          if (!alive) return;
          if (row) {
            setSession(row);
          }
          setMessages(rows);
          return refreshTraces(sessionId);
        })
        .catch(error => console.log('[Moxia] refresh session failed', error));
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [sessionId, focusTick, refreshTraces, scheduleScrollToBottom]);

  const config = useMemo(
    () => parseSessionConfig(session?.config_json),
    [session?.config_json],
  );

  const capability = useMemo(
    () => getCapability(session?.capability_key ?? 'chat'),
    [session?.capability_key],
  );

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
      if (readMessageMeta(message.meta_json).type === 'cards') {
        cardsIndices.push(index);
      }
    });
    if (cardsIndices.length <= 1) {
      return new Set<number>();
    }
    const last = cardsIndices[cardsIndices.length - 1];
    return new Set(cardsIndices.filter(index => index !== last));
  }, [messages]);

  // Question state per row in O(n): the nearest following user message answers
  // any question before it. Avoids `slice`/forward scans inside renderItem.
  const questionContextByIndex = useMemo(() => {
    const out: QuestionContext[] = new Array(messages.length);
    let nextUserContent: string | undefined;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      out[i] = { answered: nextUserContent !== undefined, answerText: nextUserContent };
      if (messages[i].role === 'user') {
        nextUserContent = messages[i].content;
      }
    }
    return out;
  }, [messages]);

  const nextStage = useMemo(() => {
    if (mode !== 'stage') {
      return undefined;
    }
    const nextStageIdx = nextEnabledIndex(stageIndex);
    if (nextStageIdx === null) {
      return undefined;
    }
    return {
      label: `下一阶段：${STAGES[nextStageIdx].label}`,
      onPress: () => {
        selectView(nextStageIdx + 1).catch(error =>
          console.log('[Moxia] next stage failed', error),
        );
      },
    };
  }, [mode, stageIndex, selectView]);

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

  const seedModel = useMemo(
    () =>
      modelChoice.configId
        ? { configId: modelChoice.configId, model: modelChoice.model }
        : null,
    [modelChoice.configId, modelChoice.model],
  );
  const {
    seeds: ideaSeeds,
    loading: ideaSeedsLoading,
    refresh: refreshIdeaSeeds,
    clear: clearIdeaSeeds,
  } = useIdeaSeeds(seedModel);

  useEffect(() => {
    if (loading || !isIdeaStage || configs.length === 0 || ideaSeedsRequestedRef.current) {
      return;
    }
    ideaSeedsRequestedRef.current = true;
    refreshIdeaSeeds();
  }, [loading, isIdeaStage, configs.length, refreshIdeaSeeds]);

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
      [capability?.prompt ?? '', config.instruction]
        .filter(part => part && part.trim())
        .join('\n\n');
    return Math.min(1, estimateRequestTokens(systemText, messages) / contextWindow);
  }, [contextWindow, session?.system_snapshot, capability?.prompt, config.instruction, messages]);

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
        if (currentSessionId.current !== session.id) return;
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

  const sendFromIdea = useCallback(
    async (raw: string, refs: ContentRef[]) => {
      const text = raw.trim();
      if (!text || !bookId) {
        return;
      }
      const workIdx = STAGES.findIndex(stage => stage.key === 'work');
      if (workIdx < 0) {
        return;
      }
      setInput('');
      setPendingRefs([]);
      await selectView(workIdx + 1, { autoSend: text, autoRefs: refs });
    },
    [bookId, selectView],
  );

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text) {
      return;
    }
    Keyboard.dismiss();
    setInput('');
    if (isIdeaStage) {
      await sendFromIdea(text, pendingRefs);
    } else {
      await submitText(text, pendingRefs);
    }
  }, [input, pendingRefs, submitText, isIdeaStage, sendFromIdea]);

  const handleIdeaSeedSelect = useCallback(
    (seed: string) => {
      if (streaming) {
        return;
      }
      Keyboard.dismiss();
      sendFromIdea(seed, pendingRefs).catch(error =>
        console.log('[Moxia] idea seed send failed', error),
      );
    },
    [streaming, pendingRefs, sendFromIdea],
  );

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
        if (currentSessionId.current === session.id) setMessages(rows);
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
      const target = await openSession(bookId, { forceNew: true });
      const db = await getDb();
      const rows = await listMessages(db, target.id);
      setActiveView(0);
      await setAiTabStage(db, bookId, '');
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
    const sIndex = activeViewRef.current - 1;
    const stage = sIndex >= 0 ? STAGES[sIndex] : null;
    if (!stage) {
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
      await deleteSessionsByStage(db, bookId, stage.key);
      await selectView(sIndex + 1, { forceNew: true });
      if (originInput) {
        setInput(originInput);
      }
      if (stage.key === 'idea') {
        clearIdeaSeeds();
        ideaSeedsRequestedRef.current = true;
        refreshIdeaSeeds();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '重置环节失败，请稍后重试。');
    }
  }, [bookId, session, streaming, selectView, toast, clearIdeaSeeds, refreshIdeaSeeds]);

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
        if (isIdeaStage) {
          ideaSeedsRequestedRef.current = true;
          refreshIdeaSeeds({ configId, model });
        }
      } catch (error) {
        console.log('[Moxia] set model failed', error);
      }
    },
    [session, isIdeaStage, refreshIdeaSeeds],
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

  const openConnectionReview = useCallback((messageId: string) => {
    if (bookId) navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate(
      'ConnectionReview', { messageId, bookId });
  }, [bookId, navigation]);

  const renderMessage = useCallback(
    ({ item, index }: { item: AiMessageRow; index: number }) => {
      const questionContext = questionContextByIndex[index];
      return (
        <MessageRowView
          item={item}
          onReviewConnections={openConnectionReview}
          categories={categories}
          cardCategoryIdById={cardCategoryIdById}
          turnTags={turnTagsByIndex[index]}
          traces={tracesByMessage.get(item.id)}
          live={liveByMessage.get(item.id)}
          dimmed={supersededCardsIndices.has(index)}
          nextStage={nextStage}
          questionAnswered={questionContext?.answered ?? false}
          questionAnswerText={questionContext?.answerText}
          onAdoptCard={handleAdoptCard}
          onOpenCard={openCardDetail}
          onAnswerQuestion={handleAnswerQuestion}
          onReroll={handleRerollQuestion}
        />
      );
    },
    [
      openConnectionReview,
      categories,
      cardCategoryIdById,
      turnTagsByIndex,
      tracesByMessage,
      liveByMessage,
      supersededCardsIndices,
      questionContextByIndex,
      nextStage,
      handleAdoptCard,
      openCardDetail,
      handleAnswerQuestion,
      handleRerollQuestion,
    ],
  );

  const stageOptions = useMemo(
    () =>
      (stageProgress?.stages ?? [])
        .filter(stage => stage.enabled)
        .map(stage => ({
          key: stage.key,
          label: stage.label,
          done: stage.done,
          enabled: stage.enabled,
        })),
    [stageProgress],
  );

  const handleSelectView = useCallback(
    (viewIndex: number) => {
      selectView(viewIndex).catch(error => console.log('[Moxia] switch view failed', error));
    },
    [selectView],
  );

  const handleSelectModel = useCallback(
    (configId: string, model: string) => {
      handleModelSelect(configId, model).catch(error =>
        console.log('[Moxia] model select failed', error),
      );
    },
    [handleModelSelect],
  );

  const handleModelEmpty = useCallback(
    () => toast.info('请先在设置 · AI 配置里添加模型。'),
    [toast],
  );

  const handleSwitcherSelect = useCallback(
    (target: AiSessionRow) => {
      handleSelectSession(target).catch(error =>
        console.log('[Moxia] session select failed', error),
      );
    },
    [handleSelectSession],
  );

  const handleSwitcherChanged = useCallback(() => {
    refreshSession().catch(error => console.log('[Moxia] refresh session failed', error));
  }, [refreshSession]);

  const handleCloseSwitcher = useCallback(() => setSwitcher(false), []);
  const handleClosePicker = useCallback(() => setPickerOpen(false), []);
  const canSend = input.trim().length > 0;
  const readScope = session ? parseSessionConfig(session.config_json).readScope : undefined;
  const scopeChapterId = readScope?.chapterId;
  useEffect(() => {
    let active = true;
    setScopeChapterTitle('');
    if (scopeChapterId && bookId) {
      getDb().then(db => getChapter(db, scopeChapterId)).then(chapter => {
        if (active && chapter?.book_id === bookId) setScopeChapterTitle(chapter.title);
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [scopeChapterId, bookId]);
  const scopeLabel = readScope?.mode === 'global' ? '全局编辑 · 完整计划'
    : readScope?.mode === 'writing' ? `写作 · ${scopeChapterTitle || (scopeChapterId ? '当前章节' : '仅显式资料')}`
    : `规划 · ${scopeChapterTitle || currentStage?.title || '按需选择'}`;
  const lastUserMessage = [...messages].reverse().find(message => message.role === 'user');
  const requestSources = parseTurnContext(lastUserMessage?.context_json).sources ?? [];
  const layerLabels = { fact: '事实', reference: '未核实设定', plan: '计划', draft: '草稿', template: '模板' };

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <Pressable onPress={() => setSwitcher(true)} hitSlop={10} style={styles.historyButton}>
          <HistoryIcon color={colors.textMuted} />
        </Pressable>
        <Pressable style={styles.titleWrap} onPress={() => setSwitcher(true)} hitSlop={6}>
          <Text style={styles.title} numberOfLines={1}>
            {isIdeaStage ? '灵感' : session?.title ?? 'AI'}
          </Text>
        </Pressable>
        {contextWindow && !isIdeaStage ? <ContextRing ratio={contextRatio} /> : null}
        <Pressable
          onPress={() => {
            handleNewSession().catch(error => console.log('[Moxia] new session failed', error));
          }}
          hitSlop={10}
          style={styles.addButton}>
          <Text style={styles.addButtonText}>＋</Text>
        </Pressable>
      </View>
      {!loading ? (
        <Pressable
          disabled={streaming}
          onPress={() => setScopePicker(true)}
          accessibilityRole="button"
          accessibilityLabel={`资料范围 ${scopeLabel}`}
          style={styles.scopeButton}>
          <Text style={styles.scopeText}>资料范围 · {scopeLabel} ▾</Text>
        </Pressable>
      ) : null}
      <ActionSheet
        visible={scopePicker}
        onClose={() => setScopePicker(false)}
        items={[
          { label: '查看最近请求的资料来源', onPress: () => setScopeSourcesOpen(true) },
          { label: '规划 · 新会话', onPress: () => {
            selectView(0, { readScope: { mode: 'planning', chapterId: readScope?.chapterId } }).catch(() => {});
          } },
          { label: scopeChapterId ? '写作 · 当前章节' : '写作 · 仅显式选择的资料', onPress: () => {
            selectView(0, { readScope: { mode: 'writing', chapterId: readScope?.chapterId } }).catch(() => {});
          } },
          { label: '全局编辑 · 允许读取完整计划', onPress: () => {
            selectView(0, { readScope: { mode: 'global' } }).catch(() => {});
          } },
        ]}
      />
      <ActionSheet
        visible={scopeSourcesOpen}
        onClose={() => setScopeSourcesOpen(false)}
        items={requestSources.length ? requestSources.map((item, index) => ({
          label: `${index + 1}. ${layerLabels[item.source.layer]} · ${item.label}`,
          disabled: true, onPress: () => {},
        })) : [{ label: '暂无附加资料来源', disabled: true, onPress: () => {} }]}
      />

      <KeyboardAvoidingView style={styles.content} behavior="padding">
        {loadError ? (
          <View style={styles.center}>
            <Text style={styles.emptyBody}>{loadError}</Text>
            <Pressable accessibilityRole="button" onPress={() => {
              setLoading(true);
              setLoadError('');
              load().catch(error => {
                setLoadError(error instanceof Error ? error.message : '导向资料加载失败。');
                setLoading(false);
              });
            }}><Text style={styles.stageRetry}>重新加载</Text></Pressable>
          </View>
        ) : null}
        {!loading && !loadError && stageReady && stageProgress && currentStage && !isIdeaStage ? (
          <CreationGuide stages={stageProgress.stages} index={stageIndex}
            onSelect={index => { selectView(index + 1).catch(error => console.log('[Moxia] switch stage failed', error)); }}
            onChapters={() => navigation.navigate('Chapters')} />
        ) : null}
        {loadError ? null : loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : isIdeaStage ? (
          <View style={styles.ideaStage}>
            <Text style={styles.ideaHint}>选一条灵感，进入作品阶段</Text>
            <IdeaSeedsPanel
              seeds={ideaSeeds}
              loading={ideaSeedsLoading}
              disabled={streaming}
              onSelect={handleIdeaSeedSelect}
              onReroll={() => refreshIdeaSeeds()}
            />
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
                : '直接输入消息开始对话。'}
            </Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={styles.list}
            data={messages}
            keyExtractor={keyExtractor}
            renderItem={renderMessage}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            onScroll={handleListScroll}
            onContentSizeChange={handleContentSizeChange}
            scrollEventThrottle={16}
          />
        )}

        {!loading ? (
          <View style={styles.chips}>
            <ViewPicker
              activeView={activeView}
              stages={stageOptions}
              onSelect={handleSelectView}
            />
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
            {mode === 'chat' || stageReady ? (
              <>
                <ModelPicker
                  configs={configs}
                  configId={currentConfig?.id}
                  model={currentModel}
                  open="up"
                  onSelect={handleSelectModel}
                  onEmpty={handleModelEmpty}
                />
                {thinkingChip}
              </>
            ) : null}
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
              placeholder={
                mode === 'stage'
                  ? isIdeaStage
                    ? '输入一句灵感，或从上方选一条…'
                    : '描述你想生成的内容…'
                  : '输入消息…'
              }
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
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel="发送"
                style={[styles.sendButton, styles.sendIconButton, !canSend && styles.sendDisabled]}>
                <SendIcon color={colors.onAccent} size={20} />
              </Pressable>
            )}
          </View>
        </View>
        ) : null}
      </KeyboardAvoidingView>

      {bookId ? (
        <ContentRefPicker
          visible={pickerOpen}
          bookId={bookId}
          value={pendingRefs}
          onChange={handlePendingRefsChange}
          onClose={handleClosePicker}
        />
      ) : null}

      <ConfirmDialog
        visible={staleIndex !== null}
        title="上游内容已更新"
        message="上游卡片已变化。可以继续当前对话修订，或保留旧对话并新建对话。"
        confirmLabel="新建对话"
        onConfirm={() => {
          const index = staleIndex;
          setStaleIndex(null);
          if (index !== null) {
            selectView(index + 1, { forceNew: true }).catch(error =>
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
        presetNames={presetNameById}
        activeSessionId={session?.id ?? null}
        onSelect={handleSwitcherSelect}
        onChanged={handleSwitcherChanged}
        onActiveDeleted={handleActiveDeleted}
        onClose={handleCloseSwitcher}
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
  scopeButton: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  scopeText: { color: colors.textMuted, fontSize: fontSize.sm },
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
  stageRetry: { color: colors.accent, fontSize: fontSize.md, fontWeight: '700' },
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
  ideaStage: {
    flex: 1,
    justifyContent: 'center',
  },
  ideaHint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.lg,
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
