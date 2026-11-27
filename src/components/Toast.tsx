import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type ToastVariant = 'info' | 'success' | 'error';

type ToastState = {
  id: number;
  message: string;
  variant: ToastVariant;
};

type ToastApi = {
  info: (message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const VISIBLE_MS = 2200;

const ACCENT: Record<ToastVariant, string> = {
  info: colors.accent,
  success: colors.success,
  error: colors.danger,
};

/**
 * Top-anchored, non-blocking toast. One is shown at a time; a newer toast
 * replaces the current one. Tap to dismiss. Wrap the app once with
 * `<ToastProvider>` and call `useToast()` anywhere below it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-12)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(1);

  const clearTimers = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const show = useCallback(
    (message: string, variant: ToastVariant) => {
      if (!message.trim()) {
        return;
      }
      clearTimers();
      setToast({ id: nextId.current++, message, variant });
    },
    [clearTimers],
  );

  const dismiss = useCallback(() => {
    clearTimers();
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 160,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: -12,
        duration: 160,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setToast(null);
      }
    });
  }, [opacity, translateY, clearTimers]);

  // Animate in whenever a new toast appears; auto-dismiss after a delay.
  useEffect(() => {
    if (!toast) {
      return;
    }
    opacity.setValue(0);
    translateY.setValue(-12);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    ]).start();
    hideTimer.current = setTimeout(() => dismiss(), VISIBLE_MS);
    return clearTimers;
  }, [toast, opacity, translateY, dismiss, clearTimers]);

  const api = useMemo<ToastApi>(
    () => ({
      info: message => show(message, 'info'),
      success: message => show(message, 'success'),
      error: message => show(message, 'error'),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.wrap,
            { top: insets.top + spacing.sm, opacity, transform: [{ translateY }] },
          ]}>
          <Pressable onPress={dismiss} style={styles.toast} accessibilityRole="alert">
            <View style={[styles.accent, { backgroundColor: ACCENT[toast.variant] }]} />
            <Text style={styles.message} numberOfLines={4}>
              {toast.message}
            </Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'stretch',
    maxWidth: 560,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(148,163,184,0.4)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  accent: {
    width: 4,
  },
  message: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    lineHeight: 20,
    fontWeight: '600',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
