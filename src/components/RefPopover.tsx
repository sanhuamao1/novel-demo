import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { MarkdownView } from './MarkdownView';

type Props = {
  visible: boolean;
  name: string;
  content: string;
  itemNameById: Map<string, string>;
  onOpenItem: () => void;
  onClose: () => void;
};

export function RefPopover({
  visible,
  name,
  content,
  itemNameById,
  onOpenItem,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {name}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>
          <View style={styles.body}>
            {content.trim() ? (
              <MarkdownView
                value={content}
                itemNameById={itemNameById}
                style={styles.markdown}
              />
            ) : (
              <Text style={styles.empty}>这张卡片还没有正文。</Text>
            )}
          </View>
          <Pressable
            onPress={() => {
              onClose();
              onOpenItem();
            }}
            style={({ pressed }) => [styles.open, pressed && styles.openPressed]}>
            <Text style={styles.openText}>打开编辑</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '72%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
    marginRight: spacing.md,
  },
  close: {
    color: colors.textMuted,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
  markdown: {
    flex: 1,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    padding: spacing.lg,
  },
  open: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  openPressed: {
    backgroundColor: colors.accentPressed,
  },
  openText: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
});
