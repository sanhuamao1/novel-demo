import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { MentionSelection } from '../lib/mentions';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { MarkdownView } from './MarkdownView';

type Props = {
  visible: boolean;
  name: string;
  content: string;
  mentions?: MentionSelection[];
  onRefPress?: (id: string) => void;
  onOpenItem?: () => void;
  onClose: () => void;
};

const ICON_BASE = {
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function EditIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        {...ICON_BASE}
        d="M15 5 l4 4 M4 20 l1 -4 L16 5 a2 2 0 0 1 3 3 L8 19 l-4 1z"
        stroke={color}
        strokeWidth={1.8}
      />
    </Svg>
  );
}

function CloseIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path {...ICON_BASE} d="M6 6 l12 12 M18 6 l-12 12" stroke={color} strokeWidth={1.9} />
    </Svg>
  );
}

export function RefPopover({
  visible,
  name,
  content,
  mentions,
  onRefPress,
  onOpenItem,
  onClose,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {name}
            </Text>
            {onOpenItem ? (
              <Pressable
                onPress={() => {
                  onClose();
                  onOpenItem();
                }}
                hitSlop={8}
                accessibilityLabel="打开编辑"
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
                <EditIcon color={colors.accent} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="关闭"
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
              <CloseIcon color={colors.textMuted} />
            </Pressable>
          </View>
          <View style={styles.body}>
            {content.trim() ? (
              <MarkdownView
                value={content}
                mentions={mentions}
                onRefPress={onRefPress}
                style={styles.markdown}
              />
            ) : (
              <Text style={styles.empty}>这张卡片还没有正文。</Text>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: '100%',
    maxHeight: '80%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
    marginRight: spacing.xs,
  },
  iconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  pressed: {
    opacity: 0.6,
  },
  body: {
    flexShrink: 1,
  },
  markdown: {
    flexGrow: 0,
    maxHeight: 420,
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    padding: spacing.lg,
  },
});
