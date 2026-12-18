import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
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
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';
import { BackButton } from '../../components/BackButton';
import { ChipSkeleton } from '../../components/Skeleton';
import { HistoryIcon } from '../../components/HistoryIcon';
import { MessageBubble } from '../../components/MessageBubble';
import { ModelPicker } from '../../components/ModelPicker';
import { ResetIcon } from '../../components/ResetIcon';
import { SendIcon } from '../../components/SendIcon';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { isAiConfigured, listConfigs } from '../../db/repos/aiConfigs';
import { listMessages } from '../../db/repos/aiMessages';
import { listTracesBySession } from '../../db/repos/aiTraces';
import { getSession, setModel } from '../../db/repos/aiSessions';
import { getLastUsedModel, setLastUsedModel } from '../../db/repos/settings';
import type { AiConfigRow, AiMessageRow, AiSessionRow, AiTraceRow } from '../../db/types';
import { SessionSwitcherSheet } from '../ai/SessionSwitcherSheet';
import {
  abort,
  openSession,
  send,
  setActiveSession,
  subscribe,
  type LiveStreamState,
} from '../../ai/conversationStore';
import { generateIdeaSeeds } from '../../ai/ideaSeedsRuntime';
import { chooseModel } from '../../lib/sceneModel';
import { formatAnswer, type ReplyQuestion } from '../../lib/question';
import type { ParsedCard } from '../../lib/cards';
import { collectAdoptedCards, createWorkFromAdopted, hasWorkCard, markCardAdopted } from '../../lib/stages';
import { setAiTabStage } from '../../db/repos/settings';
import type { RootStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'BookIdea'>;

const keyExtractor = (item: AiMessageRow) => item.id;

type QuestionContext = { answered: boolean; answerText?: string };

type IdeaMessageRowProps = {
  item: AiMessageRow;
  traces?: AiTraceRow[];
  live?: LiveStreamState;
  questionAnswered: boolean;
  questionAnswerText?: string;
  onAnswer: (
    question: ReplyQuestion,
    payload: Parameters<typeof formatAnswer>[1],
  ) => void;
  onReroll: (question: ReplyQuestion) => void;
  onAdoptCard: (messageId: string, card: ParsedCard, index: number) => Promise<void>;
  onOpenCard: (messageId: string, index: number) => void;
  onCreate: () => Promise<void>;
  createDisabled: boolean;
  createLabel: string;
};

const IdeaMessageRowView = memo(function IdeaMessageRow({
  item,
  traces,
  live,
  questionAnswered,
  questionAnswerText,
  onAnswer,
  onReroll,
  onAdoptCard,
  onOpenCard,
  onCreate,
  createDisabled,
  createLabel,
}: IdeaMessageRowProps) {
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
    (cardIndex: number) => onOpenCard(messageId, cardIndex),
    [messageId, onOpenCard],
  );
  const handleCreate = useCallback(() => {
    onCreate().catch(error => console.log('[Moxia] create work failed', error));
  }, [onCreate]);
  return (
    <MessageBubble
      role={item.role}
      content={item.content}
      status={item.status}
      metaJson={item.meta_json}
      traces={traces}
      live={live}
      questionAnswered={questionAnswered}
      questionAnswerText={questionAnswerText}
      onAnswerQuestion={onAnswer}
      onReroll={onReroll}
      onAdoptCard={handleAdoptCard}
      onOpenCard={handleOpenCard}
      onCreate={handleCreate}
      createDisabled={createDisabled}
      createLabel={createLabel}
    />
  );
});

/** Group persisted agent steps by the message they belong to. */
function groupTraces(rows: AiTraceRow[]): Map<string, AiTraceRow[]> {
  const map = new Map<string, AiTraceRow[]>();
  for (const row of rows) {
    if (!row.message_id) {
      continue;
    }
    const list = map.get(row.message_id) ?? [];
    list.push(row);
    map.set(row.message_id, list);
  }
  return map;
}

/** Plus glyph for the "new conversation" header action. */
function PlusGlyph({ color, size = 20 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1="12" y1="5" x2="12" y2="19" stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1="5" y1="12" x2="19" y2="12" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function BookIdeaScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const toast = useToast();
  const { selectBook } = useCurrentBook();
  const inputRef = useRef<TextInputInstance | null>(null);
  const listRef = useRef<FlatList<AiMessageRow>>(null);
  /** Follow the bottom while it stays pinned there (default on entry). */
  const stickToBottomRef = useRef(true);

  const sessionIdParam = route.params?.sessionId ?? null;

  const [session, setSession] = useState<AiSessionRow | null>(null);
  const [messages, setMessages] = useState<AiMessageRow[]>([]);
  const [tracesByMessage, setTracesByMessage] = useState<Map<string, AiTraceRow[]>>(
    new Map(),
  );
  const [liveByMessage, setLiveByMessage] = useState<Map<string, LiveStreamState>>(
    new Map(),
  );
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [configs, setConfigs] = useState<AiConfigRow[]>([]);
  const [lastUsed, setLastUsed] = useState<{ configId: string; model: string } | null>(null);
  const [seeds, setSeeds] = useState<string[]>([]);
  const [seedsLoading, setSeedsLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  /** True once a work card has been adopted (enables 「创建作品」). */
  const [canCreate, setCanCreate] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const seedsRequestedRef = useRef(false);
  /** Session resolved last time, so returning (e.g. from card detail) reuses it. */
  const resolvedSessionIdRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const db = await getDb();
    const [aiConfigured, nextConfigs, last] = await Promise.all([
      isAiConfigured(db),
      listConfigs(db),
      getLastUsedModel(db),
    ]);
    setConfigured(aiConfigured);
    setConfigs(nextConfigs);
    setLastUsed(last);
    let target = sessionIdParam ? await getSession(db, sessionIdParam) : null;
    if (!target && resolvedSessionIdRef.current) {
      target = await getSession(db, resolvedSessionIdRef.current);
    }
    if (!target) {
      target = await openSession(null, { stageKey: 'setup' });
    }
    resolvedSessionIdRef.current = target.id;
    const [rows, cards, traceRows] = await Promise.all([
      listMessages(db, target.id),
      collectAdoptedCards(db, target.id),
      listTracesBySession(db, target.id),
    ]);
    setSession(target);
    setMessages(rows);
    setTracesByMessage(groupTraces(traceRows));
    setCanCreate(hasWorkCard(cards));
    setStreaming(false);
    setLoading(false);
    stickToBottomRef.current = true;
  }, [sessionIdParam]);

  useFocusEffect(
    useCallback(() => {
      load().catch(error => {
        console.log('[Moxia] load book idea failed', error);
        setLoading(false);
      });
      return () => setActiveSession(null);
    }, [load]),
  );

  const sessionId = session?.id ?? null;

  const modelChoice = useMemo(
    () =>
      chooseModel({
        configs,
        session: session
          ? { ai_config_id: session.ai_config_id, model: session.model }
          : null,
        lastUsed,
      }),
    [configs, session, lastUsed],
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

  useEffect(() => {
    if (!sessionId) {
      return;
    }
    setActiveSession(sessionId);
    const unsubscribe = subscribe(sessionId, delta => {
      if (delta.status === 'streaming') {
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
          requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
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
      setMessages(previous => {
        const index = previous.findIndex(message => message.id === delta.messageId);
        if (index === -1) {
          return previous;
        }
        const next = previous.slice();
        next[index] = { ...next[index], content: delta.content, status: delta.status };
        return next;
      });
      // Reload from DB so the final `meta_json` (type / error) and the
      // persisted agent steps (reasoning / tool calls) take effect.
      getDb()
        .then(db =>
          Promise.all([
            getSession(db, sessionId),
            listMessages(db, sessionId),
            listTracesBySession(db, sessionId),
          ]),
        )
        .then(([row, rows, traceRows]) => {
          if (row) {
            setSession(row);
          }
          setMessages(rows);
          setTracesByMessage(groupTraces(traceRows));
        })
        .catch(error => console.log('[Moxia] refresh idea session failed', error));
    });
    return () => unsubscribe();
  }, [sessionId]);

  const refreshSeeds = useCallback(
    async (model?: { configId: string; model: string } | null) => {
      if (seedsLoading) {
        return;
      }
      setSeedsLoading(true);
      try {
        const choice =
          model ??
          (modelChoice.configId
            ? { configId: modelChoice.configId, model: modelChoice.model }
            : null);
        setSeeds(await generateIdeaSeeds(4, choice));
      } catch (error) {
        console.log('[Moxia] idea seeds failed', error);
      } finally {
        setSeedsLoading(false);
      }
    },
    [seedsLoading, modelChoice],
  );

  // Generate one-line story suggestions for an empty conversation (once).
  useEffect(() => {
    if (loading || !configured || messages.length > 0 || seedsRequestedRef.current) {
      return;
    }
    seedsRequestedRef.current = true;
    refreshSeeds().catch(error => console.log('[Moxia] idea seeds failed', error));
  }, [loading, configured, messages.length, refreshSeeds]);

  const showSeeds = !loading && messages.length === 0;

  const submitText = useCallback(
    async (raw: string) => {
      if (!session) {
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
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '请稍后重试。');
      }
    },
    [session, streaming, toast],
  );

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text) {
      return;
    }
    Keyboard.dismiss();
    setInput('');
    submitText(text).catch(error => console.log('[Moxia] idea send failed', error));
  }, [input, submitText]);

  const handleStop = useCallback(() => {
    if (session) {
      abort(session.id);
    }
  }, [session]);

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
        // Refresh the idea suggestions with the newly chosen model while empty.
        if (messages.length === 0) {
          refreshSeeds({ configId, model }).catch(error =>
            console.log('[Moxia] idea seeds failed', error),
          );
        }
      } catch (error) {
        console.log('[Moxia] set model failed', error);
      }
    },
    [session, messages.length, refreshSeeds],
  );

  const handleAnswer = useCallback(
    (question: ReplyQuestion, payload: Parameters<typeof formatAnswer>[1]) => {
      submitText(formatAnswer(question, payload)).catch(error =>
        console.log('[Moxia] answer question failed', error),
      );
    },
    [submitText],
  );

  const handleReroll = useCallback(
    (question: ReplyQuestion) => {
      submitText(`换个方向，重新给「${question.topic}」这题的选项`).catch(error =>
        console.log('[Moxia] reroll question failed', error),
      );
    },
    [submitText],
  );

  /** Adopt a single card (start page: only records it on the message meta). */
  const handleAdoptCard = useCallback(
    async (messageId: string, card: ParsedCard, index: number) => {
      if (!session) {
        return;
      }
      try {
        const db = await getDb();
        await markCardAdopted(db, messageId, index, card);
        const [rows, cards] = await Promise.all([
          listMessages(db, session.id),
          collectAdoptedCards(db, session.id),
        ]);
        setMessages(rows);
        setCanCreate(hasWorkCard(cards));
        toast.success('已采纳');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '采纳失败，请稍后重试。');
      }
    },
    [session, toast],
  );

  /** Open a card's detail page (edit / preview / adopt). */
  const openCardDetail = useCallback(
    (messageId: string, index: number) => {
      navigation.navigate('CardDraftDetail', { messageId, index, mode: 'create' });
    },
    [navigation],
  );

  /** Start a brand-new idea session and regenerate inspiration stories. */
  const handleNewIdea = useCallback(async () => {
    if (streaming && session) {
      abort(session.id);
    }
    setHistoryOpen(false);
    try {
      const target = await openSession(null, { stageKey: 'setup', forceNew: true });
      resolvedSessionIdRef.current = target.id;
      if (sessionIdParam) {
        navigation.setParams({ sessionId: undefined });
      }
      setSession(target);
      setMessages([]);
      setTracesByMessage(new Map());
      setLiveByMessage(new Map());
      setCanCreate(false);
      setStreaming(false);
      setInput('');
      setSeeds([]);
      stickToBottomRef.current = true;
      // Regenerate stories for the fresh (empty) conversation.
      seedsRequestedRef.current = true;
      const model = modelChoice.configId
        ? { configId: modelChoice.configId, model: modelChoice.model }
        : null;
      refreshSeeds(model).catch(error => console.log('[Moxia] idea seeds failed', error));
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '请稍后重试。');
    }
  }, [streaming, session, sessionIdParam, navigation, modelChoice, refreshSeeds, toast]);

  /** Create the book from all adopted cards, then enter the in-book 导向 mode. */
  const handleCreate = useCallback(async () => {
    if (!session || creating) {
      return;
    }
    try {
      const db = await getDb();
      const cards = await collectAdoptedCards(db, session.id);
      if (!hasWorkCard(cards)) {
        toast.error('请先采纳作品卡。');
        return;
      }
      setCreating(true);
      const bookId = await createWorkFromAdopted(db, cards, session.id);
      await setAiTabStage(db, 'setup');
      await selectBook(bookId);
      navigation.reset({ index: 0, routes: [{ name: 'Main', params: { tab: 'Ai' } }] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '创建失败，请重试。');
      setCreating(false);
    }
  }, [session, creating, selectBook, navigation, toast]);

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

  const renderMessage = useCallback(
    ({ item, index }: { item: AiMessageRow; index: number }) => {
      const questionContext = questionContextByIndex[index];
      return (
        <IdeaMessageRowView
          item={item}
          traces={tracesByMessage.get(item.id)}
          live={liveByMessage.get(item.id)}
          questionAnswered={questionContext?.answered ?? false}
          questionAnswerText={questionContext?.answerText}
          onAnswer={handleAnswer}
          onReroll={handleReroll}
          onAdoptCard={handleAdoptCard}
          onOpenCard={openCardDetail}
          onCreate={handleCreate}
          createDisabled={!canCreate || creating}
          createLabel={creating ? '创建中…' : '创建作品'}
        />
      );
    },
    [
      questionContextByIndex,
      tracesByMessage,
      liveByMessage,
      handleAnswer,
      handleReroll,
      handleAdoptCard,
      openCardDetail,
      handleCreate,
      canCreate,
      creating,
    ],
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

  const handleHistorySelect = useCallback(
    (target: AiSessionRow) => {
      setHistoryOpen(false);
      setInput('');
      resolvedSessionIdRef.current = target.id;
      if (target.id !== sessionIdParam) {
        navigation.setParams({ sessionId: target.id });
      }
    },
    [sessionIdParam, navigation],
  );

  const handleHistoryActiveDeleted = useCallback(() => {
    setHistoryOpen(false);
    setInput('');
    resolvedSessionIdRef.current = null;
    navigation.setParams({ sessionId: undefined });
  }, [navigation]);

  const handleHistoryChanged = useCallback(() => {}, []);
  const handleCloseHistory = useCallback(() => setHistoryOpen(false), []);
  const canSend = input.trim().length > 0;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom },
      ]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title} numberOfLines={1}>
          {session?.title && session.title !== '未命名会话' ? session.title : '导向'}
        </Text>
        {sessionIdParam ? (
          <Pressable
            onPress={() => {
              handleNewIdea().catch(error =>
                console.log('[Moxia] new idea failed', error),
              );
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="新对话"
            style={({ pressed }) => [styles.headerIcon, pressed && styles.headerIconPressed]}>
            <PlusGlyph color={colors.accent} size={18} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setHistoryOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="导向历史"
          style={({ pressed }) => [styles.headerIcon, pressed && styles.headerIconPressed]}>
          <HistoryIcon color={colors.accent} size={20} />
        </Pressable>
      </View>

      {!configured ? (
        <Pressable
          onPress={() => navigation.navigate('AiConfigList')}
          style={styles.configBanner}>
          <Text style={styles.configBannerText}>还没有可用的 AI 模型，点此配置 →</Text>
        </Pressable>
      ) : null}

      <KeyboardAvoidingView style={styles.content} behavior="padding">
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.center} />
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

        {showSeeds ? (
          <View style={styles.seeds}>
            {seedsLoading && seeds.length === 0 ? (
              <ChipSkeleton />
            ) : (
              seeds.map((seed, index) => (
                <Pressable
                  key={`${index}-${seed}`}
                  onPress={() => {
                    submitText(seed).catch(error =>
                      console.log('[Moxia] idea seed send failed', error),
                    );
                  }}
                  disabled={streaming}
                  style={({ pressed }) => [styles.seedChip, pressed && styles.seedPressed]}>
                  <Text style={styles.seedText}>{seed}</Text>
                </Pressable>
              ))
            )}
            <Pressable
              onPress={() => {
                refreshSeeds().catch(error => console.log('[Moxia] idea seeds failed', error));
              }}
              disabled={seedsLoading}
              hitSlop={6}
              style={styles.reroll}>
              <Text style={[styles.rerollText, seedsLoading && styles.disabled]}>换一组</Text>
            </Pressable>
          </View>
        ) : null}

        {configured ? (
          <View style={styles.chips}>
            <ModelPicker
              configs={configs}
              configId={modelChoice.configId}
              model={modelChoice.model}
              open="down"
              onSelect={handleSelectModel}
              onEmpty={handleModelEmpty}
            />
            <Pressable
              onPress={() => {
                handleNewIdea().catch(error =>
                  console.log('[Moxia] new idea failed', error),
                );
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="生成灵感故事"
              style={({ pressed }) => [styles.newIdeaButton, pressed && styles.seedPressed]}>
              <ResetIcon color={colors.accent} size={15} />
              <Text style={styles.newIdeaText}>生成灵感故事</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.inputBar}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="说说你的想法…"
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            multiline
            textAlignVertical="top"
            autoCorrect={false}
          />
          {streaming ? (
            <Pressable onPress={handleStop} style={styles.stopButton}>
              <Text style={styles.stopLabel}>停止</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={handleSend}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="发送"
              style={[styles.sendButton, !canSend && styles.disabled]}>
              <SendIcon color={colors.onAccent} size={20} />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      <SessionSwitcherSheet
        visible={historyOpen}
        bookId={null}
        scope="global"
        activeSessionId={session?.id ?? null}
        onSelect={handleHistorySelect}
        onChanged={handleHistoryChanged}
        onActiveDeleted={handleHistoryActiveDeleted}
        onClose={handleCloseHistory}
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
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  headerIconPressed: {
    opacity: 0.85,
  },
  configBanner: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(248,113,113,0.14)',
  },
  configBannerText: {
    color: colors.danger,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  newIdeaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: 'auto',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  newIdeaText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  seeds: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  seedChip: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  seedPressed: {
    opacity: 0.7,
  },
  seedText: {
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  reroll: {
    alignSelf: 'flex-end',
  },
  rerollText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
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
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  stopButton: {
    height: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  stopLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.4,
  },
});

