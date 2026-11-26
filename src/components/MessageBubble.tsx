import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AiMessageStatus } from '../db/types';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { MarkdownBlock } from './MarkdownView';

type Props = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  status: AiMessageStatus;
  metaJson?: string;
  itemNameById: Map<string, string>;
};

function readError(metaJson: string): string | null {
  try {
    const parsed = JSON.parse(metaJson) as { error?: unknown };
    return typeof parsed?.error === 'string' && parsed.error ? parsed.error : null;
  } catch {
    return null;
  }
}

export const MessageBubble = memo(function MessageBubbleView({
  role,
  content,
  status,
  metaJson,
  itemNameById,
}: Props) {
  const isUser = role === 'user';
  const errorDetail = status === 'error' && metaJson ? readError(metaJson) : null;

  if (isUser) {
    return (
      <View style={[styles.row, styles.rowUser]}>
        <View style={[styles.bubble, styles.userBubble]}>
          <Text style={styles.userText}>{content}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.row, styles.rowAssistant]}>
      <View style={[styles.bubble, styles.assistantBubble]}>
        {content.trim() ? (
          <MarkdownBlock value={content} itemNameById={itemNameById} />
        ) : status === 'streaming' ? (
          <Text style={styles.placeholder}>正在生成…</Text>
        ) : (
          <Text style={styles.placeholder}>（无内容）</Text>
        )}
        {status === 'streaming' ? <Text style={styles.cursor}>▍</Text> : null}
        {status === 'aborted' ? <Text style={styles.status}>已中止</Text> : null}
        {status === 'error' ? (
          <Text style={[styles.status, styles.statusError]}>
            {errorDetail ? `生成失败：${errorDetail}` : '生成失败'}
          </Text>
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
});
