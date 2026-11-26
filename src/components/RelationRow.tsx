import { useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { Relation } from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { Popover, type PopoverItem } from './Popover';

export type RelationConfig = {
  forward: boolean;
  both: boolean;
  desc: boolean;
};

type Props = {
  relation: Relation;
  config: RelationConfig;
  cardTitles: string[];
  invalid: boolean;
  onChange: (next: Relation) => void;
  onRemove: () => void;
  onCopy: () => void;
};

type PickTarget = 'from' | 'to';
type Anchor = { x: number; y: number; w: number; h: number };

const SYMBOL: Record<Relation['dir'], string> = {
  forward: '→',
  both: '—',
};

const ROW_H = 40;

function MoreIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Circle cx="5" cy="12" r="1.8" fill={color} />
      <Circle cx="12" cy="12" r="1.8" fill={color} />
      <Circle cx="19" cy="12" r="1.8" fill={color} />
    </Svg>
  );
}

function CopyIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Rect
        x="9"
        y="9"
        width="11"
        height="11"
        rx="2"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
      />
      <Path
        d="M5 15 V6 a2 2 0 0 1 2 -2 h9"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function TrashIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path
        d="M5 7 h14 M10 7 V5 a1 1 0 0 1 1 -1 h2 a1 1 0 0 1 1 1 V7 M7 7 l1 12 a1 1 0 0 0 1 1 h6 a1 1 0 0 0 1 -1 l1 -12 M10 11 v6 M14 11 v6"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function RelationRow({
  relation,
  config,
  cardTitles,
  invalid,
  onChange,
  onRemove,
  onCopy,
}: Props) {
  const { width } = useWindowDimensions();
  const [picking, setPicking] = useState<PickTarget | null>(null);
  const [editingDesc, setEditingDesc] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const moreRef = useRef<ComponentRef<typeof Pressable>>(null);

  const showRadio = config.forward && config.both;
  const options = useMemo(() => {
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const title of cardTitles) {
      if (!seen.has(title)) {
        seen.add(title);
        unique.push(title);
      }
    }
    return unique;
  }, [cardTitles]);

  const pick = (title: string) => {
    if (picking === 'from') {
      onChange({ ...relation, from: title });
    } else if (picking === 'to') {
      onChange({ ...relation, to: title });
    }
    setPicking(null);
  };

  const openMore = () => {
    moreRef.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h }));
  };

  const moreItems: PopoverItem[] = [
    {
      key: 'copy',
      label: '复制',
      icon: <CopyIcon color={colors.text} />,
      onPress: onCopy,
    },
    {
      key: 'delete',
      label: '删除',
      color: colors.danger,
      icon: <TrashIcon color={colors.danger} />,
      onPress: onRemove,
    },
  ];

  return (
    <View style={[styles.row, invalid && styles.rowInvalid]}>
      <Pressable
        onPress={() => setPicking('from')}
        style={[styles.chip, invalid && styles.chipInvalid]}>
        <Text
          style={[styles.chipText, !relation.from && styles.chipPlaceholder]}
          numberOfLines={1}>
          {relation.from || '卡片1'}
        </Text>
        <Text style={styles.caret}>▾</Text>
      </Pressable>

      {showRadio ? (
        <View style={styles.segment}>
          <Pressable
            onPress={() => onChange({ ...relation, dir: 'forward' })}
            style={[styles.dirBtn, relation.dir === 'forward' && styles.dirBtnOn]}>
            <Text
              style={[styles.dirText, relation.dir === 'forward' && styles.dirTextOn]}>
              →
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChange({ ...relation, dir: 'both' })}
            style={[styles.dirBtn, relation.dir === 'both' && styles.dirBtnOn]}>
            <Text style={[styles.dirText, relation.dir === 'both' && styles.dirTextOn]}>
              —
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.dirFixed}>
          <Text style={styles.dirFixedText}>{SYMBOL[relation.dir]}</Text>
        </View>
      )}

      <Pressable
        onPress={() => setPicking('to')}
        style={[styles.chip, invalid && styles.chipInvalid]}>
        <Text
          style={[styles.chipText, !relation.to && styles.chipPlaceholder]}
          numberOfLines={1}>
          {relation.to || '卡片2'}
        </Text>
        <Text style={styles.caret}>▾</Text>
      </Pressable>

      {config.desc ? (
        <Pressable
          onPress={() => setEditingDesc(true)}
          style={({ pressed }) => [styles.descCell, pressed && styles.pressed]}>
          <Text
            style={[styles.descText, !relation.desc && styles.descPlaceholder]}
            numberOfLines={1}>
            {relation.desc || '描述'}
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        ref={moreRef}
        onPress={openMore}
        hitSlop={8}
        accessibilityLabel="更多操作"
        style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}>
        <MoreIcon color={colors.textMuted} />
      </Pressable>

      <Popover
        visible={anchor !== null}
        items={moreItems}
        onClose={() => setAnchor(null)}
        top={anchor ? anchor.y + anchor.h + 4 : 0}
        right={anchor ? Math.max(spacing.lg, width - (anchor.x + anchor.w)) : spacing.lg}
      />

      <Modal
        visible={picking !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPicking(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPicking(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>选择卡片</Text>
            {options.length === 0 ? (
              <Text style={styles.sheetEmpty}>本分类还没有卡片。</Text>
            ) : (
              <ScrollView style={styles.sheetScroll} bounces={false}>
                {options.map(title => (
                  <Pressable
                    key={title}
                    onPress={() => pick(title)}
                    style={({ pressed }) => [styles.sheetItem, pressed && styles.sheetPressed]}>
                    <Text style={styles.sheetItemText} numberOfLines={1}>
                      {title}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={editingDesc}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingDesc(false)}>
        <Pressable style={styles.descBackdrop} onPress={() => setEditingDesc(false)}>
          <Pressable style={styles.descCard} onPress={() => {}}>
            <Text style={styles.descCardTitle}>描述</Text>
            <TextInput
              value={relation.desc}
              onChangeText={desc => onChange({ ...relation, desc })}
              placeholder="描述（可选）"
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.accent}
              autoFocus
              multiline
              style={styles.descModalInput}
            />
            <Pressable
              onPress={() => setEditingDesc(false)}
              style={({ pressed }) => [styles.descDone, pressed && styles.pressed]}>
              <Text style={styles.descDoneText}>完成</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.xs,
  },
  rowInvalid: {
    borderWidth: 1,
    borderColor: colors.danger,
  },
  pressed: {
    opacity: 0.6,
  },
  chip: {
    flex: 1,
    minWidth: 0,
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  chipInvalid: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.danger,
  },
  chipText: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  chipPlaceholder: {
    color: colors.textMuted,
    fontWeight: '400',
  },
  caret: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  segment: {
    height: ROW_H,
    flexDirection: 'row',
    gap: 2,
  },
  dirBtn: {
    width: 28,
    height: ROW_H,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  dirBtnOn: {
    backgroundColor: colors.accent,
  },
  dirText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  dirTextOn: {
    color: colors.onAccent,
  },
  dirFixed: {
    width: 28,
    height: ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dirFixedText: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  descCell: {
    flex: 1,
    minWidth: 0,
    height: ROW_H,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
  },
  descText: {
    color: colors.text,
    fontSize: fontSize.sm,
  },
  descPlaceholder: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  moreBtn: {
    width: 32,
    height: ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  descBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  descCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  descCardTitle: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  descModalInput: {
    minHeight: 88,
    maxHeight: 200,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 22,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    textAlignVertical: 'top',
  },
  descDone: {
    alignSelf: 'flex-end',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  descDoneText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  sheet: {
    maxHeight: '62%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
  },
  sheetTitle: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
  sheetEmpty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    padding: spacing.lg,
  },
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  sheetItem: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  sheetPressed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  sheetItemText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
});
