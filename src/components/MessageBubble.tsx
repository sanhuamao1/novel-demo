import { memo, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { readMessageMeta } from '../lib/messageMeta';
import {
  parseReplyWithMeta,
  splitStreamingContent,
  type AnswerPayload,
  type ReplyQuestion,
} from '../lib/reply';
import type { CategoryLite } from '../lib/adoptCards';
import { resolveCardDraft, resolveCardIcon } from '../lib/adoptCards';
import type { ParsedCard } from '../lib/cards';
import type { AiMessageStatus, AiTraceRow } from '../db/types';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CategoryIcon } from './CategoryIcon';
import { CheckIcon } from './CheckIcon';
import { CopyButton } from './CopyButton';
import { GeneratingIndicator } from './GeneratingIndicator';
import { MarkdownBlock } from './MarkdownView';
import { QuestionCard } from './QuestionCard';
import { TraceBlock } from './TraceBlock';

type Props = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: AiMessageStatus;
  metaJson?: string;
  itemNameById: Map<string, string>;
  categories?: CategoryLite[];
  /** Card ids from this session's associations (for 新建 / 更新 tagging). */
  allowedCardIds?: Set<string>;
  /** Card id → its real category id; cross-category ids are not updates. */
  cardCategoryIdById?: Map<string, string>;
  /** Question reply support. */
  questionAnswered?: boolean;
  questionAnswerText?: string;
  onAnswerQuestion?: (question: ReplyQuestion, payload: AnswerPayload) => void;
  onReroll?: (question: ReplyQuestion) => void;
  /** Adopt a single card of this reply. */
  onAdoptCard?: (card: ParsedCard, index: number) => void;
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
};

export const MessageBubble = memo(function MessageBubbleView({
  role,
  content,
  status,
  metaJson,
  itemNameById,
  categories,
  allowedCardIds,
  cardCategoryIdById,
  questionAnswered,
  questionAnswerText,
  onAnswerQuestion,
  onReroll,
  onAdoptCard,
  onOpenCard,
  dimmed,
  nextStage,
  onCreate,
  createDisabled,
  createLabel,
  turnTags,
  traces,
}: Props) {
  const isUser = role === 'user';
  const meta = useMemo(() => readMessageMeta(metaJson), [metaJson]);
  const streaming = status === 'streaming';
  const parsed = useMemo(
    () => (!streaming && content.trim() ? parseReplyWithMeta(content) : null),
    [streaming, content],
  );
  const reply = parsed?.reply ?? null;
  const thinking = parsed?.thinking ?? '';
  const streamSplit = useMemo(
    () => (streaming ? splitStreamingContent(content) : { thinking: '', jsonStarted: false }),
    [streaming, content],
  );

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

  const isWide =
    reply?.type === 'cards' || reply?.type === 'question';

  const streamingLabel =
    meta.type === 'cards'
      ? '正在生成卡片'
      : meta.type === 'question'
        ? '正在思考'
        : '正在生成';

  const streamingBody = streaming ? (
    <>
      {streamSplit.thinking ? (
        <View style={styles.thinkingLive}>
          <Text style={styles.thinkingText} selectable>
            {streamSplit.thinking}
          </Text>
        </View>
      ) : null}
      {streamSplit.jsonStarted ? (
        <GeneratingIndicator label={streamingLabel} />
      ) : streamSplit.thinking ? null : (
        <GeneratingIndicator label="正在思考" />
      )}
    </>
  ) : null;

  return (
    <View style={[styles.row, styles.rowAssistant]}>
      <View style={[styles.bubble, styles.assistantBubble, isWide && styles.wideBubble]}>
        {streaming ? (
          streamingBody
        ) : (
          <>
            {traces && traces.length > 0 ? <TraceBlock traces={traces} /> : null}
            {thinking ? <ThinkingBlock text={thinking} /> : null}
            {reply && reply.type === 'question' && onAnswerQuestion ? (
          <QuestionCard
            question={reply}
            answered={questionAnswered}
            answerText={questionAnswerText}
            onAnswer={payload => onAnswerQuestion(reply, payload)}
            onReroll={onReroll ? () => onReroll(reply) : undefined}
          />
        ) : reply && reply.type === 'cards' ? (
          <CardList
            cards={reply.items}
            categories={categories ?? []}
            allowedCardIds={allowedCardIds}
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
        ) : reply && reply.type === 'text' && reply.content ? (
          <MarkdownBlock value={reply.content} itemNameById={itemNameById} selectable />
        ) : content.trim() ? (
          <MarkdownBlock value={content} itemNameById={itemNameById} selectable />
        ) : (
          <Text style={styles.placeholder}>（无内容）</Text>
        )}
          </>
        )}
        {streaming ? <Text style={styles.cursor}>▍</Text> : null}
        {status === 'aborted' ? <Text style={styles.status}>已中止</Text> : null}
        {status === 'error' ? (
          <Text style={[styles.status, styles.statusError]}>
            {meta.error ? `生成失败：${meta.error}` : '生成失败'}
          </Text>
        ) : null}
        {!streaming && reply?.type === 'text' && reply.content ? (
          <View style={styles.actions}>
            <CopyButton text={reply.content} />
          </View>
        ) : null}
      </View>
    </View>
  );
});

/**
 * Unified card list for an assistant "cards" reply (both 常规 and 导向).
 * Visual: header stats + per-item icon / 新建|更新 tag / title. Interaction:
 * tap a row to open its detail page; tap the check button to adopt that card.
 */
function CardList({
  cards,
  categories,
  allowedCardIds,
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
  allowedCardIds?: Set<string>;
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
  const adoptedSet = new Set(adoptedIndices);
  const anyAdopted = adoptedIndices.length > 0;

  const resolved = useMemo(() => {
    return cards.map(card => {
      const { isUpdate } = resolveCardDraft(
        card,
        categories,
        allowedCardIds,
        cardCategoryIdById,
      );
      return {
        icon: resolveCardIcon(card, categories),
        isUpdate,
      };
    });
  }, [cards, categories, allowedCardIds, cardCategoryIdById]);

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
            <Pressable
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
            </Pressable>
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

/** Collapsible "thinking process" block shown above a finished reply. */
function ThinkingBlock({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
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
  thinkingLive: {
    marginBottom: spacing.xs,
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
