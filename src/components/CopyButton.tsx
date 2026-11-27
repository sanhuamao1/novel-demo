import { useCallback, useEffect, useRef, useState } from 'react';
import { Clipboard, Pressable, StyleSheet } from 'react-native';
import { colors, radius } from '../theme/tokens';
import { CheckIcon, CopyIcon } from './CopyIcon';

type Props = {
  text: string;
  /** Accessible label; defaults to "复制". */
  label?: string;
};

/** Icon-only copy button that briefly shows a check after copying. */
export function CopyButton({ text, label = '复制' }: Props) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handlePress = useCallback(() => {
    Clipboard.setString(text);
    setCopied(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => setCopied(false), 1400);
  }, [text]);

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={copied ? '已复制' : label}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      {copied ? (
        <CheckIcon color={colors.success} size={16} />
      ) : (
        <CopyIcon color={colors.textMuted} size={16} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  pressed: {
    opacity: 0.6,
    backgroundColor: colors.surfaceAlt,
  },
});
