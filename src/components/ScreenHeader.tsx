import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BackButton } from './BackButton';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  title: string;
  /** Right-side actions (e.g. an add button). */
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** List-screen header: back arrow, flex title, optional trailing actions. */
export function ScreenHeader({ title, right, style }: Props) {
  const navigation = useNavigation();

  return (
    <View style={[styles.header, style]}>
      <BackButton onPress={() => navigation.goBack()} />
      <Text style={styles.title}>{title}</Text>
      {right}
    </View>
  );
}

/** Accent circular "＋" action used in list headers. */
export function AddButton({ onPress, label = '＋' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="新建"
      style={styles.addButton}>
      <Text style={styles.addButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  addButton: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  addButtonText: {
    color: colors.onAccent,
    fontSize: fontSize.lg,
    fontWeight: '800',
    lineHeight: 20,
  },
});
