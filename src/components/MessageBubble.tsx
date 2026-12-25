import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { readMessageMeta } from '../lib/messageMeta';
import type { AnswerPayload, ReplyQuestion } from '../lib/question';
import type { CategoryLite } from '../lib/adoptCards';
import { resolveCardDraft, resolveCardIcon } from '../lib/adoptCards';
import type { ParsedCard } from '../lib/cards';
import type { AiMessageStatus, AiTraceRow } from '../db/types';
import type { LiveStreamState } from '../ai';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';
import { CheckIcon } from './CheckIcon';
import { CopyButton } from './CopyButton';
import {
  CardListSkeleton,
  PulseDot,
  QuestionSkeleton,
  TextSkeleton,
} from './Skeleton';
import { MarkdownBlock } from './MarkdownView';
import { QuestionCard } from './QuestionCard';
import { TraceBlock } from './TraceBlock';
import { RenameProposal } from './RenameProposal';

type Props = {
  messageId?: string;
  bookId?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: AiMessageStatus;
  metaJson?: string;
  categories?: CategoryLite[];
  /** Card id → its real category id; a same-category id is an update. */
  cardCategoryIdById?: Map<string, string>;
  /** Question reply support. */
  questionAnswered?: boolean;
  questionAnswerText?: string;
  onAnswerQuestion?: (question: ReplyQuestion, payload: AnswerPayload) => void;
  onReroll?: (question: ReplyQuestion) => void;
  /** Adopt a single card of this reply. */
  onAdoptCard?: (card: ParsedCard, index: number) => void;
  onReviewConnections?: () => void;
  /** Open a card's detail page. */
  onOpenCard?: (index: number, isUpdate: boolean) => void;
  /** A newer cards reply superseded this one: dim it and disable interaction. */
  dimmed?: boolean;
  /** Extra button shown below the list, e.g. next stage. */
  nextStage?: { label: string; onPress: () => void };
  /** Start page: create the book from adopted cards (shown below the list). */
  onCreate?: () => void;
  createDisabled?: boolean;
  createLabel?: string;
  /** Read-only `@` association tags shown above a user message's text. */
  turnTags?: { key: string; label: string; color?: string }[];
  /** Persisted agent steps (reasoning / tool calls) for this assistant reply. */
  traces?: AiTraceRow[];
  /** Live streaming state (steps / reasoning / text / expected skeleton). */
  live?: LiveStreamState;
  sources?: { label: string; layer: string }[];
};

export const MessageBubble = memo(function MessageBubbleView({
  messageId,
  bookId,
  role,
  content,
  status,
  metaJson,
  categories,
  cardCategoryIdById,
  questionAnswered,
  questionAnswerText,
  onAnswerQuestion,
  onReroll,
  onAdoptCard,
  onOpenCard,
  onReviewConnections,
  dimmed,
  nextStage,
  onCreate,
  createDisabled,
  createLabel,
  turnTags,
  traces,
  live,
  sources,
}: Props) {
  const [showSources, setShowSources] = useState(false);
  const isUser = role === 'user';
  const meta = useMemo(() => readMessageMeta(metaJson), [metaJson]);
  const streaming = status === 'streaming';
  // Structured payloads live in meta; text lives in content. Build a single view
  // the render branches below can switch on.
  const view = useMemo(() => {
    if (meta.type === 'connections') return { type: 'connections' as const };
    if (meta.type === 'rename') return { type: 'rename' as const };
    if (meta.type === 'cards' && meta.items.length > 0) {
      return { type: 'cards' as const, items: meta.items };
    }
    if (meta.type === 'question' && meta.question) {
      return { type: 'question' as const, question: meta.question };
    }
    return content.trim() ? { type: 'text' as const, content } : null;
  }, [meta.type, meta.items, meta.question, content]);
  const thinking = meta.reasoning;
  const preamble = meta.preamble;

  if (isUser) {
    return (
      <View style={[styles.row, styles.rowUser]}>
        <View style={[styles.bubble, styles.userBubble]}>
          {turnTags && turnTags.length > 0 ? (
            <View style={styles.userTagRow}>
              {turnTags.map(tag => {
                const color = tag.color ?? colors.accent;
                return (
                  <View
                    key={tag.key}
                    style={[
                      styles.userTag,
                      { borderColor: `${color}73`, backgroundColor: `${color}1f` },
                    ]}>
                    <Text style={[styles.userTagText, { color }]} numberOfLines={1}>
                      @{tag.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
          <Text style={styles.userText} selectable>
            {content}
          </Text>
          <View style={styles.userActions}>
            <CopyButton text={content} />
          </View>
        </View>
      </View>
    );
  }

  const wideFinal = view?.type === 'cards' || view?.type === 'question' || view?.type === 'connections' || view?.type === 'rename';

  return (
    <View style={[styles.row, styles.rowAssistant]}>
      <View
        style={[
          styles.bubble,
          styles.assistantBubble,
          streaming ? styles.streamingBubble : wideFinal && styles.wideBubble,
        ]}>
        {streaming ? (
          <LiveReply live={live} />
        ) : (
          <>
            {traces && traces.length > 0 ? <TraceBlock traces={traces} /> : null}
            {thinking ? <ThinkingBlock text={thinking} /> : null}
            {preamble ? <PreambleBlock text={preamble} /> : null}
            {view?.type === 'connections' ? (
          <View style={styles.cardList}>
            {meta.items.length > 0 && <CardList cards={meta.items} categories={categories ?? []}
              adoptedIndices={[]} cardCategoryIdById={cardCategoryIdById} onOpenCard={onReviewConnections} />}
            <Pressable accessibilityRole="button" disabled={!onReviewConnections} onPress={onReviewConnections}
              style={styles.nextStageButton}><Text style={styles.nextStageText}>整理关联 ›</Text></Pressable>
          </View>
        ) : view && view.type === 'rename' && meta.rename && messageId && bookId ? (
          <RenameProposal messageId={messageId} bookId={bookId} proposal={meta.rename} />
        ) : view && view.type === 'question' && onAnswerQuestion ? (
          <QuestionCard
            question={view.question}
            answered={questionAnswered}
            answerText={questionAnswerText}
            onAnswer={payload => onAnswerQuestion(view.question, payload)}
            onReroll={onReroll ? () => onReroll(view.question) : undefined}
          />
        ) : view && view.type === 'cards' ? (
          <CardList
            cards={view.items}
            categories={categories ?? []}
            cardCategoryIdById={cardCategoryIdById}
            adoptedIndices={meta.adoptedIndices}
            onAdoptCard={onAdoptCard}
            onOpenCard={onOpenCard}
            dimmed={dimmed}
            nextStage={nextStage}
            onCreate={onCreate}
            createDisabled={createDisabled}
            createLabel={createLabel}
          />
        ) : view && view.type === 'text' && view.content ? (
          <MarkdownBlock value={view.content} selectable />
        ) : (
          <Text style={styles.placeholder}>（无内容）</Text>
        )}
          </>
        )}
        {status === 'aborted' ? <Text style={styles.status}>已中止</Text> : null}
        {status === 'error' ? (
          <Text style={[styles.status, styles.statusError]}>
            {meta.error ? `生成失败：${meta.error}` : '生成失败'}
          </Text>
        ) : null}
        {!streaming && view?.type === 'text' && view.content ? (
          <View style={styles.actions}>
            <CopyButton text={view.content} />
          </View>
        ) : null}
        {!streaming && role === 'assistant' ? (
          <View style={styles.sourcePanel}>
            <Pressable accessibilityRole="button" onPress={() => setShowSources(value => !value)}>
              <Text style={styles.sourceToggle}>使用的资料 {showSources ? '⌃' : '⌄'}</Text>
            </Pressable>
            {showSources ? (sources?.length ? sources.map((source, index) => (
              <Text key={`${index}-${source.label}`} style={styles.sourceText}>
                {source.layer === 'fact' ? '事实' : source.layer === 'plan' ? '计划'
                  : source.layer === 'draft' ? '草稿' : source.layer === 'template' ? '模板' : '参考'} · {source.label}
              </Text>
            )) : <Text style={styles.sourceText}>本轮没有附加资料</Text>) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
});

/** Throttle a rapidly-updating value so expensive work runs at most every `ms`. */
function useThrottledValue<T>(value: T, ms: number): T {
  const [throttled, setThrottled] = useState(value);
  const lastAtRef = useRef(0);
  useEffect(() => {
    const elapsed = Date.now() - lastAtRef.current;
    if (elapsed >= ms) {
      lastAtRef.current = Date.now();
      setThrottled(value);
      return;
    }
    const timer = setTimeout(() => {
      lastAtRef.current = Date.now();
      setThrottled(value);
    }, ms - elapsed);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return throttled;
}

/**
 * The streaming body of an assistant reply. Renders the real thing instead of a
 * "thinking / generating" placeholder:
 *  - retrieval steps taken so far (with a breathing dot on the active one),
 *  - live reasoning text,
 *  - a skeleton for the payload that's being prepared (cards / question),
 *  - the answer text streaming in (plain-text replies).
 */
function LiveReply({ live }: { live?: LiveStreamState }) {
  const steps = live?.steps ?? [];
  const phase = live?.phase ?? null;
  const reasoning = live?.reasoning ?? '';
  const rawText = live?.text ?? '';
  const pendingKind = live?.pendingKind ?? 'text';
  // Re-lexing the whole accumulated Markdown on every streamed chunk is O(L²);
  // throttle the Markdown input to a few updates per second.
  const text = useThrottledValue(rawText, 250);

  const showCards = pendingKind === 'cards';
  const showQuestion = pendingKind === 'question';
  const hasProcess = steps.length > 0 || reasoning.length > 0;

  return (
    <View style={styles.live}>
      {reasoning ? <ThinkingBlock text={reasoning} live /> : null}
      {steps.length > 0 ? <ProcessPanel steps={steps} phase={phase} /> : null}
      {showCards ? (
        <>
          {text ? <MarkdownBlock value={text} selectable /> : null}
          <CardListSkeleton label="整理卡片…" />
        </>
      ) : showQuestion ? (
        <>
          {text ? <MarkdownBlock value={text} selectable /> : null}
          <QuestionSkeleton label="整理选项…" />
        </>
      ) : text ? (
        <View>
          <MarkdownBlock value={text} selectable />
          <Text style={styles.cursor}>▍</Text>
        </View>
      ) : !hasProcess ? (
        <TextSkeleton lines={3} />
      ) : (
        <PulseDot />
      )}
    </View>
  );
}

/** Ordered list of retrieval steps; the active one pulses, done ones are checked. */
function ProcessPanel({
  steps,
  phase,
}: {
  steps: LiveStreamState['steps'];
  phase: string | null;
}) {
  return (
    <View style={styles.process}>
      {steps.map((step, index) => {
        const active = phase !== null && index === steps.length - 1 && step.label === phase;
        return (
          <View key={`${index}-${step.label}`} style={styles.processRow}>
            <Text style={styles.processIcon}>{active ? '·' : '✓'}</Text>
            <Text style={[styles.processLabel, active && styles.processLabelActive]}>
              {step.label}
            </Text>
            {active ? <PulseDot /> : null}
          </View>
        );
      })}
    </View>
  );
}

/**
 * Unified card list for an assistant "cards" reply (both 常规 and 导向).
 * Visual: header stats + per-item icon / 新建|更新 tag / title. Interaction:
 * tap a row to open its detail page; tap the check button to adopt that card.
 */
function CardList({
  cards,
  categories,
  cardCategoryIdById,
  adoptedIndices,
  onAdoptCard,
  onOpenCard,
  dimmed,
  nextStage,
  onCreate,
  createDisabled,
  createLabel,
}: {
  cards: ParsedCard[];
  categories: CategoryLite[];
  cardCategoryIdById?: Map<string, string>;
  adoptedIndices: number[];
  onAdoptCard?: (card: ParsedCard, index: number) => void;
  onOpenCard?: (index: number, isUpdate: boolean) => void;
  dimmed?: boolean;
  nextStage?: { label: string; onPress: () => void };
  onCreate?: () => void;
  createDisabled?: boolean;
  createLabel?: string;
}) {
  const adoptedSet = useMemo(() => new Set(adoptedIndices), [adoptedIndices]);
  const anyAdopted = adoptedIndices.length > 0;

  const resolved = useMemo(() => {
    return cards.map(card => {
      const { isUpdate } = resolveCardDraft(card, categories, cardCategoryIdById);
      return {
        icon: resolveCardIcon(card, categories),
        isUpdate,
      };
    });
  }, [cards, categories, cardCategoryIdById]);

  const stats = useMemo(() => {
    let updates = 0;
    for (const item of resolved) {
      if (item.isUpdate) {
        updates += 1;
      }
    }
    return { total: cards.length, updates, creates: cards.length - updates };
  }, [cards.length, resolved]);

  return (
    <View style={styles.cardList}>
      <Text style={styles.cardStats}>
        共 {stats.total} 张 · 新建 {stats.creates} · 更新 {stats.updates}
      </Text>
      {cards.map((card, index) => {
        const target = resolved[index];
        const adopted = adoptedSet.has(index);
        return (
          <View
            key={`${index}-${card.title}`}
            style={[styles.cardRow, adopted && styles.cardRowAdopted, dimmed && styles.cardRowDimmed]}>
            <Pressable
              onPress={() => onOpenCard?.(index, target?.isUpdate ?? false)}
              disabled={!onOpenCard || dimmed}
              style={({ pressed }) => [styles.cardMain, pressed && styles.cardPressed]}>
              <CategoryIcon name={target?.icon ?? 'file'} size={15} color={colors.textMuted} />
              <Text style={[styles.cardTag, target?.isUpdate ? styles.cardTagUpdate : styles.cardTagNew]}>
                {target?.isUpdate ? '更新' : '新建'}
              </Text>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {card.title}
              </Text>
            </Pressable>
            {onAdoptCard && <Pressable
              onPress={() => onAdoptCard?.(card, index)}
              disabled={adopted || dimmed || !onAdoptCard}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={adopted ? '已采纳' : '采纳'}
              style={({ pressed }) => [
                styles.adoptIcon,
                adopted && styles.adoptIconDone,
                dimmed && styles.adoptDisabled,
                pressed && styles.cardPressed,
              ]}>
              <CheckIcon color={adopted ? colors.accent : colors.onAccent} size={16} />
            </Pressable>}
          </View>
        );
      })}
      {anyAdopted && nextStage && !dimmed ? (
        <Pressable
          onPress={nextStage.onPress}
          style={({ pressed }) => [styles.nextStageButton, pressed && styles.cardPressed]}>
          <Text style={styles.nextStageText}>{nextStage.label}</Text>
        </Pressable>
      ) : null}
      {onCreate ? (
        <Pressable
          onPress={onCreate}
          disabled={createDisabled}
          style={({ pressed }) => [
            styles.nextStageButton,
            createDisabled && styles.adoptDisabled,
            pressed && styles.cardPressed,
          ]}>
          <Text style={styles.nextStageText}>{createLabel ?? '创建作品'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Collapsible prose emitted before a cards/question tool call. Collapsed by default. */
function PreambleBlock({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.thinkingBox}>
      <Pressable
        onPress={() => setOpen(value => !value)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={open ? '收起说明' : '展开说明'}>
        <Text style={styles.thinkingToggle}>{open ? '▾ 说明' : '▸ 说明'}</Text>
      </Pressable>
      {open ? (
        <ScrollView style={styles.thinkingScroll} nestedScrollEnabled>
          <Text style={styles.thinkingText} selectable>
            {text}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

/** Collapsible "thinking process" block. Open by default while streaming. */
function ThinkingBlock({ text, live }: { text: string; live?: boolean }) {
  const [open, setOpen] = useState(live ?? false);
  return (
    <View style={styles.thinkingBox}>
      <Pressable
        onPress={() => setOpen(value => !value)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={open ? '收起思考过程' : '展开思考过程'}>
        <Text style={styles.thinkingToggle}>{open ? '▾ 思考过程' : '▸ 思考过程'}</Text>
      </Pressable>
      {open ? (
        <ScrollView style={styles.thinkingScroll} nestedScrollEnabled>
          <Text style={styles.thinkingText} selectable>
            {text}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  rowUser: {
    justifyContent: 'flex-end',
  },
  rowAssistant: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '88%',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  userBubble: {
    backgroundColor: 'rgba(56,189,248,0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(56,189,248,0.45)',
  },
  assistantBubble: {
    backgroundColor: colors.surface,
  },
  wideBubble: {
    flexGrow: 1,
    maxWidth: '90%',
  },
  streamingBubble: {
    flexGrow: 1,
    maxWidth: '88%',
  },
  userText: {
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  userTagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  userTag: {
    maxWidth: 220,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.45)',
    backgroundColor: 'rgba(56,189,248,0.12)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  userTagText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  userActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 2,
  },
  placeholder: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  cursor: {
    color: colors.accent,
    fontSize: fontSize.md,
    lineHeight: 20,
  },
  status: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  statusError: {
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: spacing.xs,
  },
  sourcePanel: { marginTop: spacing.sm },
  sourceToggle: { color: colors.textMuted, fontSize: fontSize.xs },
  sourceText: { color: colors.textMuted, fontSize: fontSize.xs, marginTop: spacing.xs },
  live: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  process: {
    gap: spacing.xs,
    marginBottom: spacing.xs,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  processRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  processIcon: {
    width: 14,
    color: colors.success,
    fontSize: fontSize.xs,
    fontWeight: '800',
    textAlign: 'center',
  },
  processLabel: {
    flex: 1,
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  processLabelActive: {
    color: colors.text,
  },
  thinkingBox: {
    marginBottom: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  thinkingToggle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  thinkingScroll: {
    maxHeight: 180,
    marginTop: spacing.xs,
  },
  thinkingText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 18,
  },
  cardList: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  cardStats: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
  },
  cardRowAdopted: {
    opacity: 0.5,
  },
  cardRowDimmed: {
    opacity: 0.4,
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardPressed: {
    opacity: 0.7,
  },
  cardTag: {
    fontSize: fontSize.xs,
    fontWeight: '800',
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  cardTagNew: {
    color: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  cardTagUpdate: {
    color: colors.warning,
    backgroundColor: 'rgba(251,191,36,0.16)',
  },
  cardTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  adoptIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
  adoptIconDone: {
    backgroundColor: 'transparent',
  },
  adoptDisabled: {
    opacity: 0.4,
  },
  nextStageButton: {
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.10)',
  },
  nextStageText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
