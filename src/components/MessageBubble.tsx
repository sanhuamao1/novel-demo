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
import type { ParsedCard } from '../lib/cards';
import type { AiMessageStatus } from '../db/types';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CardReply } from './CardReply';
import { CopyButton } from './CopyButton';
import { GeneratingIndicator } from './GeneratingIndicator';
import { MarkdownBlock } from './MarkdownView';
import { QuestionCard } from './QuestionCard';

type Props = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: AiMessageStatus;
  metaJson?: string;
  itemNameById: Map<string, string>;
  categories?: CategoryLite[];
  /** Card ids from this session's associations (for 新建 / 更新 tagging). */
  allowedCardIds?: Set<string>;
  /** Open the card review page for this message's cards. */
  onReview?: () => void;
  /** Question reply support. */
  questionAnswered?: boolean;
  questionAnswerText?: string;
  onAnswerQuestion?: (question: ReplyQuestion, payload: AnswerPayload) => void;
  onReroll?: (question: ReplyQuestion) => void;
  /** `idea` renders card replies inline as adoptable stage drafts. */
  variant?: 'chat' | 'idea';
  /** Adopt this message's cards as the current stage draft (idea variant). */
  onAdopt?: (cards: ParsedCard[]) => void;
  /** Read-only `@` association tags shown above a user message's text. */
  turnTags?: { key: string; label: string; color?: string }[];
};

export const MessageBubble = memo(function MessageBubbleView({
  role,
  content,
  status,
  metaJson,
  itemNameById,
  categories,
  allowedCardIds,
  onReview,
  questionAnswered,
  questionAnswerText,
  onAnswerQuestion,
  onReroll,
  variant = 'chat',
  onAdopt,
  turnTags,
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
          variant === 'idea' ? (
            <IdeaCardList
              cards={reply.items}
              adopted={meta.adopted}
              itemNameById={itemNameById}
              onAdopt={onAdopt}
            />
          ) : (
            <CardReply
              cards={reply.items}
              categories={categories ?? []}
              allowedCardIds={allowedCardIds}
              adopted={meta.adopted}
              onReview={onReview}
            />
          )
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

/** Inline, adoptable card list for the `idea` (导向) variant. */
function IdeaCardList({
  cards,
  adopted,
  itemNameById,
  onAdopt,
}: {
  cards: ParsedCard[];
  adopted: boolean;
  itemNameById: Map<string, string>;
  onAdopt?: (cards: ParsedCard[]) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const toggle = (index: number) => {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  return (
    <View style={styles.stageCards}>
      {cards.map((card, index) => {
        const open = !collapsed.has(index);
        return (
          <View key={`${index}-${card.title}`} style={styles.stageCard}>
            <Pressable
              onPress={() => toggle(index)}
              style={({ pressed }) => [styles.stageCardHead, pressed && styles.stageCardPressed]}>
              <View style={styles.stageCardTitleWrap}>
                {card.categoryName ? (
                  <Text style={styles.stageCardCategory}>{card.categoryName}</Text>
                ) : null}
                <Text style={styles.stageCardTitle} numberOfLines={2}>
                  {card.title}
                </Text>
              </View>
              <Text style={styles.stageCardChevron}>{open ? '▾' : '▸'}</Text>
            </Pressable>
            {open && card.contentMd.trim() ? (
              <View style={styles.stageCardBody}>
                <MarkdownBlock value={card.contentMd} itemNameById={itemNameById} selectable />
              </View>
            ) : null}
          </View>
        );
      })}
      {adopted ? (
        <View style={[styles.adoptButton, styles.adoptDone]}>
          <Text style={styles.adoptDoneText}>已采纳</Text>
        </View>
      ) : (
        <Pressable
          onPress={() => onAdopt?.(cards)}
          disabled={!onAdopt}
          style={({ pressed }) => [styles.adoptButton, pressed && styles.stageCardPressed]}>
          <Text style={styles.adoptButtonText}>采纳</Text>
        </Pressable>
      )}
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
  stageCards: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  stageCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  stageCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  stageCardPressed: {
    opacity: 0.7,
  },
  stageCardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  stageCardCategory: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  stageCardTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  stageCardChevron: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  stageCardBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  adoptButton: {
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  adoptButtonText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  adoptDone: {
    backgroundColor: 'rgba(56,189,248,0.14)',
  },
  adoptDoneText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
