import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '../theme/tokens';

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  animationType?: 'slide' | 'fade';
  /** Show the grabber pill above the content. */
  handle?: boolean;
  /** Wrap the sheet so the keyboard pushes it up (composer / form sheets). */
  keyboardAvoiding?: boolean;
  /** Extra space above the safe-area bottom inset. */
  bottomInsetExtra?: number;
  /** Extra offset from the bottom (e.g. measured keyboard height). */
  bottomOffset?: number;
  style?: StyleProp<ViewStyle>;
};

/** Backdrop + bottom sheet shell shared by pickers, menus and composer sheets. */
export function BottomSheet({
  visible,
  onClose,
  children,
  animationType = 'slide',
  handle = false,
  keyboardAvoiding = false,
  bottomInsetExtra = spacing.md,
  bottomOffset = 0,
  style,
}: Props) {
  const insets = useSafeAreaInsets();

  const sheet = (
    <Pressable
      style={[
        styles.sheet,
        {
          paddingBottom: insets.bottom + bottomInsetExtra,
          marginBottom: bottomOffset,
        },
        style,
      ]}
      onPress={() => {}}>
      {handle ? <View style={styles.handle} /> : null}
      {children}
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType={animationType} onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {keyboardAvoiding ? (
          <KeyboardAvoidingView behavior="padding" style={styles.fill}>
            {sheet}
          </KeyboardAvoidingView>
        ) : (
          sheet
        )}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  fill: {
    width: '100%',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
    marginBottom: spacing.sm,
  },
});
