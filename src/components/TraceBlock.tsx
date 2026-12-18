import { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AiTraceRow } from '../db/types';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

/** A short human label for a tool trace, e.g. `检索「主角」`. */
function toolLabel(trace: AiTraceRow): string {
  let args: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(trace.args_json ?? '{}');
    if (parsed && typeof parsed === 'object') {
      args = parsed as Record<string, unknown>;
    }
  } catch {
    // ignore
  }
  const str = (key: string) => (typeof args[key] === 'string' ? (args[key] as string) : '');
  switch (trace.tool) {
    case 'search_cards':
      return str('query') ? `检索「${str('query')}」` : '检索卡片';
    case 'list_cards':
      return `列出「${str('category') || '分类'}」`;
    case 'list_categories':
      return '查看分类';
    case 'read_card':
      return 'READ 卡片';
    case 'read_template':
      return `READ 模板「${str('key')}」`;
    case 'read_chapter':
      return 'READ 章节';
    default:
      return trace.tool ?? '工具';
  }
}

function toolIcon(tool: string | null): string {
  if (tool === 'read_card' || tool === 'read_template' || tool === 'read_chapter') {
    return '📄';
  }
  if (tool === 'search_cards' || tool === 'list_cards' || tool === 'list_categories') {
    return '🔍';
  }
  return '⚙️';
}

/**
 * Collapsible "agent process" view: the reasoning the model emitted and the
 * read-only tools it called (search / READ). These steps are display-only — they
 * are persisted for the user to inspect but never replayed into the model's
 * context.
 */
export const TraceBlock = memo(function TraceBlockView({ traces }: { traces: AiTraceRow[] }) {
  const [open, setOpen] = useState(false);
  if (traces.length === 0) {
    return null;
  }
  const toolCount = traces.filter(trace => trace.kind === 'tool').length;
  const summary =
    toolCount > 0 ? `检索过程 · ${toolCount} 步` : '思考过程';

  return (
    <View style={styles.box}>
      <Pressable
        onPress={() => setOpen(value => !value)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={open ? '收起过程' : '展开过程'}>
        <Text style={styles.toggle}>{open ? `▾ ${summary}` : `▸ ${summary}`}</Text>
      </Pressable>
      {open ? (
        <ScrollView style={styles.scroll} nestedScrollEnabled>
          {traces.map(trace =>
            trace.kind === 'reasoning' ? (
              <View key={trace.id} style={styles.item}>
                <Text style={styles.itemHead}>🧠 思考</Text>
                <Text style={styles.itemBody} selectable>
                  {trace.result_digest ?? ''}
                </Text>
              </View>
            ) : (
              <View key={trace.id} style={styles.item}>
                <Text style={styles.itemHead}>
                  {toolIcon(trace.tool)} {toolLabel(trace)}
                </Text>
                {trace.result_digest ? (
                  <Text style={styles.itemResult} selectable numberOfLines={8}>
                    {trace.result_digest}
                  </Text>
                ) : null}
              </View>
            ),
          )}
        </ScrollView>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    marginBottom: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  toggle: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  scroll: {
    maxHeight: 240,
    marginTop: spacing.xs,
  },
  item: {
    marginBottom: spacing.sm,
  },
  itemHead: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginBottom: 2,
  },
  itemBody: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 18,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: spacing.xs,
  },
  itemResult: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 16,
    fontFamily: 'monospace',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: spacing.xs,
  },
});
