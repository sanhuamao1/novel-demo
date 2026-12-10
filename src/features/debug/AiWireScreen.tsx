import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { CopyButton } from '../../components/CopyButton';
import { useToast } from '../../components/Toast';
import { openSession, send } from '../../ai/conversationStore';
import * as wireLog from '../../ai/wireLog';
import type { WireEntry, WireMessage } from '../../ai/wireLog';
import type { AiSessionRow } from '../../db/types';
import { modelContextWindow } from '../../lib/modelLimits';
import { estimateTokens } from '../../lib/tokenEstimate';
import { CAPABILITY } from '../../lib/keys';
import type { SettingsStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<SettingsStackParamList, 'AiWire'>;

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' }) as string;
const DEFAULT_INPUT = '给我生成一个人物 参考骨架模板 character';

function contentText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value === null || value === undefined) {
    return '';
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function messageSignature(message: WireMessage): string {
  return `${String(message.role)}\u0000${contentText(message.content)}\u0000${JSON.stringify(
    (message as { tool_calls?: unknown }).tool_calls ?? null,
  )}`;
}

function sameMessage(a: WireMessage, b: WireMessage): boolean {
  return messageSignature(a) === messageSignature(b);
}

function systemText(messages: WireMessage[]): string | null {
  const first = messages[0];
  if (first && first.role === 'system') {
    return contentText(first.content);
  }
  return null;
}

function messageTokens(message: WireMessage): number {
  let total = estimateTokens(contentText(message.content)) + 4;
  const calls = (message as { tool_calls?: { function?: { name?: string; arguments?: string } }[] })
    .tool_calls;
  if (Array.isArray(calls)) {
    for (const call of calls) {
      total += estimateTokens(call.function?.name ?? '') + estimateTokens(call.function?.arguments ?? '') + 8;
    }
  }
  return total;
}

type EntryView = { entry: WireEntry; newFrom: number; systemFrozen: boolean };

export function AiWireScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { bookId } = useCurrentBook();

  const [session, setSession] = useState<AiSessionRow | null>(null);
  const [input, setInput] = useState(DEFAULT_INPUT);
  const [sending, setSending] = useState(false);
  const [entries, setEntries] = useState<WireEntry[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const sessionId = session?.id ?? null;

  // Turn capture on only while this screen is open; wipe buffers on leave.
  useEffect(() => {
    wireLog.enable();
    return () => {
      wireLog.disable();
    };
  }, []);

  const refreshEntries = useCallback(() => {
    setEntries(sessionId ? wireLog.getEntries(sessionId) : []);
  }, [sessionId]);

  useEffect(() => {
    refreshEntries();
    return wireLog.subscribe(refreshEntries);
  }, [refreshEntries]);

  const openChat = useCallback(async () => {
    if (!bookId) {
      return;
    }
    try {
      const row = await openSession(bookId, { capabilityKey: CAPABILITY.chat });
      setSession(row);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '打开默认对话失败。');
    }
  }, [bookId, toast]);

  useEffect(() => {
    openChat().catch(() => {});
  }, [openChat]);

  const handleSend = useCallback(async () => {
    if (!session) {
      return;
    }
    const text = input.trim();
    if (!text || sending) {
      return;
    }
    setSending(true);
    try {
      await send(session, text, []);
      setInput('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '发送失败，请稍后重试。');
    } finally {
      setSending(false);
    }
  }, [session, input, sending, toast]);

  const handleClear = useCallback(() => {
    if (sessionId) {
      wireLog.clear(sessionId);
    }
    refreshEntries();
  }, [sessionId, refreshEntries]);

  const toggle = useCallback((key: string) => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const views = useMemo<EntryView[]>(() => {
    let prev: WireMessage[] | null = null;
    let firstSystem: string | null = null;
    return entries.map(entry => {
      const messages = entry.messages;
      let newFrom = 0;
      if (prev) {
        const max = Math.min(prev.length, messages.length);
        while (newFrom < max && sameMessage(prev[newFrom], messages[newFrom])) {
          newFrom += 1;
        }
      }
      const sys = systemText(messages);
      let systemFrozen = false;
      if (sys !== null) {
        if (firstSystem === null) {
          firstSystem = sys;
        } else {
          systemFrozen = sys === firstSystem;
        }
      }
      prev = messages;
      return { entry, newFrom, systemFrozen };
    });
  }, [entries]);

  const contextInfo = useMemo(() => {
    const last = entries[entries.length - 1];
    if (!last) {
      return null;
    }
    const window = modelContextWindow(typeof last.meta.model === 'string' ? last.meta.model : null);
    const used = last.messages.reduce((sum, message) => sum + messageTokens(message), 0);
    return { used, window, ratio: window ? Math.min(1, used / window) : 0 };
  }, [entries]);

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>请求检查器</Text>
        <Pressable onPress={handleClear} hitSlop={8} style={styles.clearButton}>
          <Text style={styles.clearText}>清空</Text>
        </Pressable>
      </View>

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="输入消息（走默认对话）"
          placeholderTextColor={colors.textMuted}
          multiline
          editable={!sending}
        />
        <Pressable
          onPress={handleSend}
          disabled={sending || !session}
          style={({ pressed }) => [
            styles.sendButton,
            (pressed || sending || !session) && styles.sendButtonDim,
          ]}>
          <Text style={styles.sendText}>{sending ? '发送中…' : '发送'}</Text>
        </Pressable>
      </View>

      {contextInfo ? (
        <View style={styles.contextBar}>
          <Text style={styles.contextText}>
            上下文 ≈ {contextInfo.used.toLocaleString()} tokens
            {contextInfo.window
              ? ` / ${contextInfo.window.toLocaleString()}（${Math.round(contextInfo.ratio * 100)}%）`
              : ''}
          </Text>
          <Text style={styles.contextHint}>system 冻结不变 · 工具结果不入历史</Text>
        </View>
      ) : (
        <Text style={styles.emptyHint}>
          {session ? '发送一条消息，查看每一步真实发给 API 的原始内容。' : '正在打开默认对话…'}
        </Text>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        showsVerticalScrollIndicator={false}>
        {views.map(({ entry, newFrom, systemFrozen }) => {
          const id = String(entry.id);
          const bodyOpen = !!expanded[`${id}-body`];
          const toolsOpen = !!expanded[`${id}-tools`];
          const rawOpen = !!expanded[`${id}-raw`];
          const response = entry.response;
          return (
            <View key={id} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>
                  第 {entry.turn} 轮 · 步骤 {entry.step}
                </Text>
                <View style={styles.badges}>
                  <View style={[styles.badge, entry.toolsEnabled ? styles.badgeTools : styles.badgeFinal]}>
                    <Text style={styles.badgeText}>
                      {entry.toolsEnabled ? '带工具' : '无工具/最终步'}
                    </Text>
                  </View>
                  {systemFrozen ? (
                    <View style={[styles.badge, styles.badgeFrozen]}>
                      <Text style={styles.badgeText}>system 未变</Text>
                    </View>
                  ) : null}
                  {response ? (
                    <View style={[styles.badge, response.error ? styles.badgeError : styles.badgeOk]}>
                      <Text style={styles.badgeText}>
                        {response.error ? '出错' : `${response.status ?? '-'} · ${response.ms}ms`}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.badge, styles.badgePending]}>
                      <Text style={styles.badgeText}>等待响应</Text>
                    </View>
                  )}
                </View>
              </View>

              <Text style={styles.metaLine} selectable>
                {entry.url}
              </Text>
              <Text style={styles.metaLine} selectable>
                model={contentText(entry.meta.model)} · temp={contentText(entry.meta.temperature)} ·
                max_tokens={contentText(entry.meta.max_tokens)} · tool_choice=
                {contentText(entry.meta.tool_choice)}
              </Text>

              <Text style={styles.sectionLabel}>
                messages（{entry.messages.length}）
              </Text>
              {entry.messages.map((message, index) => {
                const isNew = index >= newFrom;
                return (
                  <View key={`${id}-m${index}`} style={[styles.message, isNew && styles.messageNew]}>
                    <View style={styles.messageHead}>
                      <Text style={styles.messageRole}>{contentText(message.role)}</Text>
                      {isNew ? <Text style={styles.newTag}>新增</Text> : null}
                      <View style={styles.flex} />
                      <Text style={styles.tokens}>{messageTokens(message)} tok</Text>
                    </View>
                    {contentText(message.content) ? (
                      <Text style={styles.messageContent} selectable>
                        {contentText(message.content)}
                      </Text>
                    ) : null}
                    {Array.isArray((message as { tool_calls?: unknown }).tool_calls) ? (
                      <Text style={styles.toolCalls} selectable>
                        tool_calls: {contentText((message as { tool_calls?: unknown }).tool_calls)}
                      </Text>
                    ) : null}
                  </View>
                );
              })}

              {entry.tools && entry.tools.length > 0 ? (
                <>
                  <Pressable onPress={() => toggle(`${id}-tools`)} style={styles.toggleRow}>
                    <Text style={styles.sectionLabel}>tools（{entry.tools.length}）</Text>
                    <Text style={styles.toggleHint}>{toolsOpen ? '收起' : '展开'}</Text>
                  </Pressable>
                  {toolsOpen ? (
                    <Text style={styles.codeBlock} selectable>
                      {JSON.stringify(entry.tools, null, 2)}
                    </Text>
                  ) : (
                    <Text style={styles.toolNames} selectable>
                      {entry.tools
                        .map(tool => (tool as { function?: { name?: string } }).function?.name ?? '?')
                        .join('、')}
                    </Text>
                  )}
                </>
              ) : null}

              <Pressable onPress={() => toggle(`${id}-body`)} style={styles.toggleRow}>
                <Text style={styles.sectionLabel}>请求 body（原始 JSON）</Text>
                <View style={styles.toggleRight}>
                  <Text style={styles.toggleHint}>{bodyOpen ? '收起' : '展开'}</Text>
                  <CopyButton text={entry.body} label="复制请求 body" />
                </View>
              </Pressable>
              {bodyOpen ? (
                <Text style={styles.codeBlock} selectable>
                  {entry.body}
                </Text>
              ) : null}

              {response ? (
                <>
                  <Text style={styles.sectionLabel}>响应</Text>
                  {response.error ? (
                    <Text style={[styles.codeBlock, styles.errorText]} selectable>
                      {response.error}
                    </Text>
                  ) : null}
                  {response.result ? (
                    <View style={styles.responseSummary}>
                      <Text style={styles.responseLine} selectable>
                        finish_reason: {contentText(response.result.finishReason)}
                      </Text>
                      {response.result.toolCalls.length > 0 ? (
                        <Text style={styles.responseLine} selectable>
                          tool_calls:{' '}
                          {response.result.toolCalls
                            .map(
                              call =>
                                `${call.function.name}(${call.function.arguments})`,
                            )
                            .join('\n')}
                        </Text>
                      ) : null}
                      {response.result.content ? (
                        <Text style={styles.responseLine} selectable>
                          content: {response.result.content}
                        </Text>
                      ) : null}
                      {response.result.reasoning ? (
                        <Text style={[styles.responseLine, styles.muted]} selectable>
                          reasoning: {response.result.reasoning}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  <Pressable onPress={() => toggle(`${id}-raw`)} style={styles.toggleRow}>
                    <Text style={styles.sectionLabel}>响应原始文本（SSE/JSON）</Text>
                    <View style={styles.toggleRight}>
                      <Text style={styles.toggleHint}>{rawOpen ? '收起' : '展开'}</Text>
                      <CopyButton text={response.raw} label="复制响应原文" />
                    </View>
                  </Pressable>
                  {rawOpen ? (
                    <Text style={styles.codeBlock} selectable>
                      {response.raw || '（空）'}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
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
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  clearButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  clearText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    color: colors.text,
    fontSize: fontSize.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sendButton: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  sendButtonDim: {
    opacity: 0.5,
  },
  sendText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  contextBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: 2,
  },
  contextText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  contextHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  emptyHint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  scroll: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    flex: 1,
    justifyContent: 'flex-end',
  },
  badge: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeTools: { backgroundColor: 'rgba(56,189,248,0.18)' },
  badgeFinal: { backgroundColor: 'rgba(148,163,184,0.18)' },
  badgeFrozen: { backgroundColor: 'rgba(52,211,153,0.18)' },
  badgeOk: { backgroundColor: 'rgba(52,211,153,0.18)' },
  badgeError: { backgroundColor: 'rgba(248,113,113,0.2)' },
  badgePending: { backgroundColor: 'rgba(251,191,36,0.18)' },
  badgeText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  metaLine: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontFamily: MONO,
  },
  sectionLabel: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '800',
    marginTop: spacing.sm,
  },
  message: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  messageNew: {
    borderColor: colors.accent,
  },
  messageHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  messageRole: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
    fontFamily: MONO,
  },
  newTag: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  flex: { flex: 1 },
  tokens: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  messageContent: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontFamily: MONO,
    lineHeight: 18,
  },
  toolCalls: {
    color: colors.warning,
    fontSize: fontSize.xs,
    fontFamily: MONO,
  },
  toolNames: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontFamily: MONO,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  toggleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  toggleHint: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  codeBlock: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontFamily: MONO,
    lineHeight: 18,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  errorText: {
    color: colors.danger,
  },
  responseSummary: {
    gap: spacing.xs,
  },
  responseLine: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontFamily: MONO,
    lineHeight: 18,
  },
  muted: {
    color: colors.textMuted,
  },
});
