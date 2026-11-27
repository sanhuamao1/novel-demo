import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { Button } from './Button';

export type ChoiceAction = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
};

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  /** Order is preserved; typically 2–3 choices. */
  actions: ChoiceAction[];
  /** Backdrop tap / hardware back. Pass the "cancel" action's handler. */
  onCancel: () => void;
};

/**
 * Themed N-choice dialog for "pick one of several actions" (e.g. leaving an
 * editor with unsaved changes: 取消 / 直接返回 / 保存). For plain yes/no
 * confirmation prefer `ConfirmDialog`, which owns destructive + checkbox
 * semantics and is already used for delete flows.
 */
export function ChoiceDialog({ visible, title, message, actions, onCancel }: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <View style={styles.actions}>
            {actions.map(action => (
              <Button
                key={action.label}
                label={action.label}
                onPress={action.onPress}
                variant={action.variant ?? 'secondary'}
                style={styles.action}
              />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  message: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  action: {
    width: '100%',
  },
});
