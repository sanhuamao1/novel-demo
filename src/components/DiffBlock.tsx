import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import type { ChangeBlock, Range } from '../lib/diff';
import { fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  block: ChangeBlock;
};

/** Split a line into plain and highlighted spans using `[start, end)` ranges. */
function renderLine(
  line: string,
  ranges: Range[] | undefined,
  highlight: TextStyle,
  keyPrefix: string,
): React.ReactNode {
  const text = line.length > 0 ? line : ' ';
  if (!ranges || ranges.length === 0) {
    return text;
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  ranges.forEach(([start, end], index) => {
    const from = Math.max(cursor, Math.min(start, text.length));
    const to = Math.max(from, Math.min(end, text.length));

    if (from > cursor) {
      nodes.push(<Text key={`${keyPrefix}-p${index}`}>{text.slice(cursor, from)}</Text>);
    }
    if (to > from) {
      nodes.push(
        <Text key={`${keyPrefix}-h${index}`} style={highlight}>
          {text.slice(from, to)}
        </Text>,
      );
    }
    cursor = to;
  });

  if (cursor < text.length) {
    nodes.push(<Text key={`${keyPrefix}-tail`}>{text.slice(cursor)}</Text>);
  }

  return nodes;
}

/**
 * Single-column inline diff block: deleted lines on top (red + strikethrough),
 * inserted lines below (green). Read-only in v1.
 */
export function DiffBlock({ block }: Props) {
  return (
    <View style={styles.block}>
      {block.oldLines.length > 0 ? (
        <View style={styles.oldBlock}>
          {block.oldLines.map((line, index) => (
            <Text key={`old-${index}`} style={styles.oldLine}>
              {renderLine(line, block.inline.old[index], styles.inlineOld, `o${index}`)}
            </Text>
          ))}
        </View>
      ) : null}

      {block.newLines.length > 0 ? (
        <View style={styles.newBlock}>
          {block.newLines.map((line, index) => (
            <Text key={`new-${index}`} style={styles.newLine}>
              {renderLine(line, block.inline.new[index], styles.inlineNew, `n${index}`)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    marginVertical: spacing.xs,
  },
  oldBlock: {
    backgroundColor: 'rgba(248,113,113,0.14)',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  newBlock: {
    backgroundColor: 'rgba(52,211,153,0.14)',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginTop: 1,
  },
  oldLine: {
    color: '#fecaca',
    fontSize: fontSize.md,
    lineHeight: 24,
    textDecorationLine: 'line-through',
  },
  newLine: {
    color: '#bbf7d0',
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  inlineOld: {
    backgroundColor: 'rgba(248,113,113,0.42)',
    color: '#fee2e2',
  },
  inlineNew: {
    backgroundColor: 'rgba(52,211,153,0.42)',
    color: '#ecfdf5',
  },
});
