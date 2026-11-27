import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { parseCardsPayload } from '../lib/cards';
import { readMessageMeta } from '../lib/messageMeta';
import type { CategoryLite } from '../lib/adoptCards';
import type { AiMessageStatus } from '../db/types';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { CardReply, type AdoptEntry } from './CardReply';
import { CopyButton } from './CopyButton';
import { GeneratingIndicator } from './GeneratingIndicator';
import { MarkdownBlock } from './MarkdownView';

type Props = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: AiMessageStatus;
  metaJson?: string;
  itemNameById: Map<string, string>;
  categories?: CategoryLite[];
  /** Generator scene's bound target category id, if any. */
  targetCategoryId?: string | null;
  adopted?: boolean;
  onAdopt?: (entries: AdoptEntry[]) => void;
};

export const MessageBubble = memo(function MessageBubbleView({
  role,
  content,
  status,
  metaJson,
  itemNameById,
  categories,
  targetCategoryId,
  adopted,
  onAdopt,
}: Props) {
  const isUser = role === 'user';
  const meta = useMemo(() => readMessageMeta(metaJson), [metaJson]);
  const isCards = meta.outputTemplateKey === 'output_cards';
  const streaming = status === 'streaming';
  const parsedCards = useMemo(
    () => (isCards && !streaming && content.trim() ? parseCardsPayload(content) : null),
    [isCards, streaming, content],
  );

  if (isUser) {
    return (
      <View style={[styles.row, styles.rowUser]}>
        <View style={[styles.bubble, styles.userBubble]}>
          <Text style={styles.userText} selectable>
            {content}
          </Text>
        </View>
      </View>
    );
  }

  const cards =
    parsedCards && parsedCards.ok && parsedCards.cards.length > 0 ? parsedCards.cards : null;

  return (
    <View style={[styles.row, styles.rowAssistant]}>
      <View style={[styles.bubble, styles.assistantBubble, cards && styles.cardsBubble]}>
        {cards ? (
          <CardReply
            cards={cards}
            itemNameById={itemNameById}
            categories={categories ?? []}
            targetCategoryId={targetCategoryId ?? null}
            adopted={adopted}
            onAdopt={onAdopt}
          />
        ) : isCards && streaming ? (
          <GeneratingIndicator label="正在生成卡片" />
        ) : content.trim() ? (
          <MarkdownBlock value={content} itemNameById={itemNameById} selectable />
        ) : streaming ? (
          <GeneratingIndicator label="正在生成" />
        ) : (
          <Text style={styles.placeholder}>（无内容）</Text>
        )}
        {streaming ? <Text style={styles.cursor}>▍</Text> : null}
        {status === 'aborted' ? <Text style={styles.status}>已中止</Text> : null}
        {status === 'error' ? (
          <Text style={[styles.status, styles.statusError]}>
            {meta.error ? `生成失败：${meta.error}` : '生成失败'}
          </Text>
        ) : null}
        {/* Plain-text replies (including card-parse fallbacks) can be copied. */}
        {!streaming && !cards && content.trim() ? (
          <View style={styles.actions}>
            <CopyButton text={content} />
          </View>
        ) : null}
      </View>
    </View>
  );
});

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
  cardsBubble: {
    flexGrow: 1,
    maxWidth: '90%',
  },
  userText: {
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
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
});
