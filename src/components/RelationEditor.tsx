import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ParsedLine, RelDir, Relation } from '../lib/relations';
import { parseRelations, serializeRelations } from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { RelationRow, type RelationConfig } from './RelationRow';

type Props = {
  text: string;
  config: RelationConfig;
  cardTitles: string[];
  expanded: boolean;
  onToggle: () => void;
  onChange: (text: string) => void;
};

function normalizeDir(dir: RelDir, config: RelationConfig): RelDir {
  if (!config.both) {
    return 'forward';
  }
  if (!config.forward) {
    return 'both';
  }
  return dir;
}

function normalizeLines(lines: ParsedLine[], config: RelationConfig): ParsedLine[] {
  return lines.map(line => {
    if (line.kind !== 'relation') {
      return line;
    }
    const dir = normalizeDir(line.relation.dir, config);
    if (dir === line.relation.dir) {
      return line;
    }
    return { ...line, relation: { ...line.relation, dir } };
  });
}

export function RelationEditor({
  text,
  config,
  cardTitles,
  expanded,
  onToggle,
  onChange,
}: Props) {
  const [lines, setLines] = useState<ParsedLine[]>(() =>
    normalizeLines(parseRelations(text).lines, config),
  );
  const textRef = useRef(text);

  useEffect(() => {
    if (text === textRef.current) {
      return;
    }
    textRef.current = text;
    setLines(normalizeLines(parseRelations(text).lines, config));
  }, [text, config]);

  const titleSet = useMemo(() => new Set(cardTitles), [cardTitles]);

  const updateRelation = useCallback(
    (index: number, relation: Relation) => {
      const next = lines.map((line, i) =>
        i === index && line.kind === 'relation' ? { ...line, relation } : line,
      );
      setLines(next);
      const out = serializeRelations(next);
      textRef.current = out;
      onChange(out);
    },
    [lines, onChange],
  );

  const removeLine = useCallback(
    (index: number) => {
      const next = lines.filter((_, i) => i !== index);
      setLines(next);
      const out = serializeRelations(next);
      textRef.current = out;
      onChange(out);
    },
    [lines, onChange],
  );

  const addRelation = useCallback(() => {
    const dir: RelDir = config.forward ? 'forward' : 'both';
    setLines([
      ...lines,
      {
        kind: 'relation',
        line: lines.length,
        raw: '',
        relation: { from: '', to: '', dir, desc: '' },
      },
    ]);
  }, [config.forward, lines]);

  const handleAdd = useCallback(() => {
    if (!expanded) {
      onToggle();
    }
    addRelation();
  }, [expanded, onToggle, addRelation]);

  const copyLine = useCallback(
    (index: number) => {
      const line = lines[index];
      if (!line || line.kind !== 'relation') {
        return;
      }
      const copy: ParsedLine = {
        kind: 'relation',
        line: index + 1,
        raw: '',
        relation: { ...line.relation },
      };
      const next = [...lines.slice(0, index + 1), copy, ...lines.slice(index + 1)];
      setLines(next);
      const out = serializeRelations(next);
      textRef.current = out;
      onChange(out);
    },
    [lines, onChange],
  );

  const errorCount = lines.filter(
    line => line.kind === 'raw' && line.reason,
  ).length;
  const relationCount = lines.filter(line => line.kind === 'relation').length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={onToggle}
          style={styles.headerMain}
          accessibilityRole="button"
          accessibilityLabel={expanded ? '收起关系列表' : '展开关系列表'}>
          <Text style={styles.headerTitle}>关系</Text>
          <Text style={styles.headerCount}>{relationCount}</Text>
          {errorCount > 0 ? <Text style={styles.headerError}>{errorCount} 行异常</Text> : null}
          <View style={styles.headerSpacer} />
          <Text style={styles.headerToggle}>{expanded ? '▾' : '▸'}</Text>
        </Pressable>
        <Pressable
          onPress={handleAdd}
          hitSlop={8}
          accessibilityLabel="添加关系"
          style={({ pressed }) => [styles.headerAdd, pressed && styles.headerAddPressed]}>
          <Text style={styles.headerAddText}>＋</Text>
        </Pressable>
      </View>

      {expanded ? (
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {lines.length === 0 ? (
            <Text style={styles.empty}>还没有关系，点顶部 ＋ 添加。</Text>
          ) : null}

          {lines.map((line, index) => {
            if (line.kind === 'raw') {
              if (line.raw.trim() === '') {
                return null;
              }
              return (
                <View
                  key={`raw-${index}`}
                  style={[styles.rawRow, line.reason && styles.rawRowError]}>
                  <Text
                    style={[styles.rawText, line.reason && styles.rawError]}
                    numberOfLines={2}>
                    {line.reason ? `⚠ ${line.raw}` : line.raw}
                  </Text>
                  <Pressable onPress={() => removeLine(index)} hitSlop={10}>
                    <Text style={styles.removeText}>✕</Text>
                  </Pressable>
                </View>
              );
            }
            const rel = line.relation;
            const invalid =
              (rel.from !== '' && !titleSet.has(rel.from)) ||
              (rel.to !== '' && !titleSet.has(rel.to));
            return (
              <RelationRow
                key={`rel-${index}`}
                relation={rel}
                config={config}
                cardTitles={cardTitles}
                invalid={invalid}
                onChange={next => updateRelation(index, next)}
                onRemove={() => removeLine(index)}
                onCopy={() => copyLine(index)}
              />
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  headerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  headerSpacer: {
    flex: 1,
  },
  headerTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  headerCount: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  headerError: {
    color: colors.danger,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  headerToggle: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  headerAdd: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAddPressed: {
    opacity: 0.6,
  },
  headerAddText: {
    color: colors.accent,
    fontSize: fontSize.xl,
    fontWeight: '800',
    lineHeight: 24,
  },
  body: {
    maxHeight: 260,
  },
  bodyContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    paddingVertical: spacing.sm,
  },
  rawRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  rawRowError: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.danger,
  },
  rawText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  rawError: {
    color: colors.danger,
  },
  removeText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
});
