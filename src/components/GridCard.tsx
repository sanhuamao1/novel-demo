import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  title: string;
  preview?: string;
  /** Leading glyph (pin, category icon) shown before the title. */
  leading?: ReactNode;
  /** Small accent chip under the preview (category / zone name). */
  chip?: string;
  onPress: () => void;
  onLongPress?: () => void;
};

/** Two-column grid card used by card lists and the outline home. */
export const GridCard = memo(function GridCardView({
  title,
  preview,
  leading,
  chip,
  onPress,
  onLongPress,
}: Props) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.titleRow}>
        {leading}
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {preview ? (
        <Text style={styles.preview} numberOfLines={2}>
          {preview}
        </Text>
      ) : null}
      {chip ? (
        <View style={styles.chip}>
          <Text style={styles.chipText} numberOfLines={1}>
            {chip}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flex: 1,
    maxWidth: '50%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pressed: {
    opacity: 0.85,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  title: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  preview: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.xs,
  },
  chip: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(56,189,248,0.16)',
    maxWidth: '100%',
  },
  chipText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
});
