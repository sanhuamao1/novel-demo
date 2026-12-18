import { memo, useCallback, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

export type ViewPickerStage = {
  key: string;
  label: string;
  done: boolean;
  enabled: boolean;
};

type Props = {
  /** 0 = 对话; 1.. = stages[view - 1]. */
  activeView: number;
  /** Enabled stages only, in display order. */
  stages: ViewPickerStage[];
  onSelect: (viewIndex: number) => void;
};

type Anchor = { x: number; y: number; w: number; h: number };

const CARD_WIDTH = 232;
const ROW_HEIGHT = 36;

/** 「视图」chip with a two-column (常规 / 阶段) popover. */
export const ViewPicker = memo(function ViewPickerView({ activeView, stages, onSelect }: Props) {
  const { width, height } = useWindowDimensions();
  const chipRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  const openPopover = useCallback(() => {
    chipRef.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h }));
  }, []);

  const close = useCallback(() => setAnchor(null), []);

  const select = useCallback(
    (viewIndex: number) => {
      setAnchor(null);
      onSelect(viewIndex);
    },
    [onSelect],
  );

  const currentLabel =
    activeView === 0 ? '对话' : stages[activeView - 1]?.label ?? '对话';

  const cardWidth = Math.min(CARD_WIDTH, width - spacing.lg * 2);
  const bottom = anchor ? height - anchor.y + 6 : 0;
  const right = anchor ? Math.max(spacing.lg, width - (anchor.x + anchor.w)) : spacing.lg;
  const left = Math.min(
    Math.max(spacing.lg, width - right - cardWidth),
    Math.max(spacing.lg, width - spacing.lg - cardWidth),
  );

  return (
    <>
      <Pressable ref={chipRef} onPress={openPopover} style={styles.chip}>
        <Text style={styles.label}>视图</Text>
        <Text style={styles.value} numberOfLines={1}>
          {currentLabel}
        </Text>
      </Pressable>

      <Modal visible={anchor !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <View style={[styles.card, { bottom, left, width: cardWidth }]}>
            <View style={styles.columns}>
              <View style={styles.column}>
                <Text style={styles.header}>常规</Text>
                <Pressable
                  onPress={() => select(0)}
                  style={({ pressed }) => [styles.chatItem, pressed && styles.itemPressed]}>
                  <Text
                    style={[styles.itemText, activeView === 0 && styles.itemTextActive]}>
                    对话
                  </Text>
                  {activeView === 0 ? <Text style={styles.check}>✓</Text> : null}
                </Pressable>
              </View>

              <View style={styles.divider} />

              <View style={styles.column}>
                <Text style={styles.header}>阶段</Text>
                <ScrollView
                  bounces={false}
                  showsVerticalScrollIndicator={false}
                  style={styles.stageScroll}
                  contentContainerStyle={styles.stageList}>
                  {stages.map((stage, index) => {
                    const isActive = activeView === index + 1;
                    const prevDone = index > 0 && stages[index - 1].done;
                    return (
                      <Pressable
                        key={stage.key}
                        onPress={() => select(index + 1)}
                        style={({ pressed }) => [
                          styles.stageItem,
                          pressed && styles.itemPressed,
                        ]}>
                        <View style={styles.track}>
                          {index > 0 ? (
                            <View
                              style={[
                                styles.railTop,
                                (stage.done || prevDone) && styles.railDone,
                              ]}
                            />
                          ) : null}
                          {index < stages.length - 1 ? (
                            <View
                              style={[styles.railBottom, stage.done && styles.railDone]}
                            />
                          ) : null}
                          <View
                            style={[
                              styles.dot,
                              stage.done && styles.dotDone,
                              isActive && styles.dotActive,
                            ]}>
                            {stage.done ? <Text style={styles.dotCheck}>✓</Text> : null}
                          </View>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.itemText,
                            stage.done && styles.itemTextDone,
                            isActive && styles.itemTextActive,
                          ]}>
                          {stage.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            </View>
          </View>
        </Pressable>
      </Modal>
    </>
  );
});

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    maxWidth: '100%',
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  value: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  card: {
    position: 'absolute',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(148,163,184,0.45)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  columns: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: spacing.xs,
  },
  column: {
    flex: 1,
    minWidth: 0,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(148,163,184,0.35)',
    marginVertical: spacing.xs,
  },
  header: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  chatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: ROW_HEIGHT,
    paddingHorizontal: spacing.md,
  },
  stageScroll: {
    maxHeight: 260,
  },
  stageList: {
    paddingBottom: spacing.xs,
  },
  stageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ROW_HEIGHT,
    paddingHorizontal: spacing.md,
  },
  track: {
    width: 16,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railTop: {
    position: 'absolute',
    top: 0,
    height: '50%',
    width: 2,
    backgroundColor: colors.border,
  },
  railBottom: {
    position: 'absolute',
    bottom: 0,
    height: '50%',
    width: 2,
    backgroundColor: colors.border,
  },
  railDone: {
    backgroundColor: colors.accent,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textMuted,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  dotActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.3)',
  },
  dotCheck: {
    color: colors.onAccent,
    fontSize: 8,
    fontWeight: '900',
    lineHeight: 10,
  },
  itemPressed: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  itemText: {
    flexShrink: 1,
    marginLeft: spacing.sm,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  itemTextDone: {
    color: colors.textMuted,
  },
  itemTextActive: {
    color: colors.accent,
    fontWeight: '800',
  },
  check: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
