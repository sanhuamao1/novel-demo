import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
import { BackButton } from '../../components/BackButton';
import { GeneratingIndicator } from '../../components/GeneratingIndicator';
import { MessageBubble } from '../../components/MessageBubble';
import { SendIcon } from '../../components/SendIcon';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { isAiConfigured } from '../../db/repos/aiConfigs';
import { listMessages } from '../../db/repos/aiMessages';
import { getSession } from '../../db/repos/aiSessions';
import { presetSceneId } from '../../db/presets';
import type { AiMessageRow, AiSessionRow } from '../../db/types';
import {
  abort,
  openSession,
  send,
  setActiveSession,
  subscribe,
} from '../../ai/conversationStore';
import { generateIdeaSeeds } from '../../ai/ideaSeedsRuntime';
import { formatAnswer, questionAnswered, type ReplyQuestion } from '../../lib/reply';
import type { RootStackParamList } from '../../nav/types';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'BookIdea'>;

const EMPTY_NAMES: Map<string, string> = new Map();

export function BookIdeaScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const toast = useToast();
  const inputRef = useRef<TextInputInstance | null>(null);
  const listRef = useRef<FlatList<AiMessageRow>>(null);
  /** Follow the bottom while it stays pinned there (default on entry). */
  const stickToBottomRef = useRef(true);

  const sessionIdParam = route.params?.sessionId ?? null;

  const [session, setSession] = useState<AiSessionRow | null>(null);
  const [messages, setMessages] = useState<AiMessageRow[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [seeds, setSeeds] = useState<string[]>([]);
  const [seedsLoading, setSeedsLoading] = useState(false);
  const seedsRequestedRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    const db = await getDb();
    setConfigured(await isAiConfigured(db));
    let target = sessionIdParam ? await getSession(db, sessionIdParam) : null;
    if (!target) {
      target = await openSession(null, presetSceneId('book_idea'));
    }
    const rows = await listMessages(db, target.id);
    setSession(target);
    setMessages(rows);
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
      if (delta.status === 'streaming') {
        if (stickToBottomRef.current) {
          requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
        }
      } else {
        // Reload from DB so the final `meta_json` (type / error) takes effect.
        getDb()
          .then(db => Promise.all([getSession(db, sessionId), listMessages(db, sessionId)]))
          .then(([row, rows]) => {
            if (row) {
              setSession(row);
            }
            setMessages(rows);
          })
          .catch(error => console.log('[Moxia] refresh idea session failed', error));
      }
    });
    return () => unsubscribe();
  }, [sessionId]);

  const refreshSeeds = useCallback(async () => {
    if (seedsLoading) {
      return;
    }
    setSeedsLoading(true);
    try {
      setSeeds(await generateIdeaSeeds(4));
    } catch (error) {
      console.log('[Moxia] idea seeds failed', error);
    } finally {
      setSeedsLoading(false);
    }
  }, [seedsLoading]);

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
    setInput('');
    submitText(text).catch(error => console.log('[Moxia] idea send failed', error));
  }, [input, submitText]);

  const handleStop = useCallback(() => {
    if (session) {
      abort(session.id);
    }
  }, [session]);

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

  const renderMessage = useCallback(
    ({ item, index }: { item: AiMessageRow; index: number }) => (
      <MessageBubble
        role={item.role}
        content={item.content}
        status={item.status}
        metaJson={item.meta_json}
        itemNameById={EMPTY_NAMES}
        variant="idea"
        questionAnswered={questionAnswered(messages, index)}
        questionAnswerText={
          messages.slice(index + 1).find(message => message.role === 'user')?.content
        }
        onAnswerQuestion={handleAnswer}
        onReroll={handleReroll}
        onOpenBlueprint={() => navigation.navigate('Blueprint', { messageId: item.id })}
      />
    ),
    [messages, handleAnswer, handleReroll, navigation],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title} numberOfLines={1}>
          {session?.title && session.title !== '未命名会话' ? session.title : '灵感起书'}
        </Text>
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

        {showSeeds ? (
          <View style={styles.seeds}>
            {seedsLoading && seeds.length === 0 ? (
              <GeneratingIndicator label="正在生成灵感" />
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
              disabled={!input.trim()}
              accessibilityRole="button"
              accessibilityLabel="发送"
              style={[styles.sendButton, !input.trim() && styles.disabled]}>
              <SendIcon color={colors.onAccent} size={20} />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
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
