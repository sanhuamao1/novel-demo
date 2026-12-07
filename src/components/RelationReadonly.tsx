import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RelationView } from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  relations: RelationView[];
  onOpen: (otherId: string) => void;
};

const SYMBOL: Record<RelationView['dir'], string> = {
  out: '→',
  in: '←',
  both: '—',
  parent: '⊃',
  child: '⊂',
};

export function RelationReadonly({ relations, onOpen }: Props) {
  if (relations.length === 0) {
    return null;
  }
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>关系</Text>
      <View style={styles.list}>
        {relations.map((relation, index) => (
          <Pressable
            key={`${relation.dir}-${relation.other}-${index}`}
            onPress={() => onOpen(relation.otherId)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
            <Text style={styles.symbol}>{SYMBOL[relation.dir]}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {relation.other}
            </Text>
            {relation.desc ? (
              <Text style={styles.desc} numberOfLines={1}>
                · {relation.desc}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  heading: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    letterSpacing: 1,
  },
  list: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    maxWidth: '100%',
  },
  rowPressed: {
    opacity: 0.7,
  },
  symbol: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  name: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
    flexShrink: 1,
  },
  desc: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    flexShrink: 1,
  },
});
