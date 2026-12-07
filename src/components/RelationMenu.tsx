import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Relation } from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { PromptDialog } from './PromptDialog';

type Props = {
  visible: boolean;
  nodeId: string;
  nodeLabel: string;
  relations: Relation[];
  descEnabled: boolean;
  onClose: () => void;
  onDelete: (relation: Relation) => void;
  onUpdateDesc: (relation: Relation, desc: string) => void;
};

type Row = {
  key: string;
  symbol: string;
  other: string;
  desc: string;
  relation: Relation;
  canEditDesc: boolean;
};

const SYMBOL = {
  out: '→',
  in: '←',
  both: '—',
  parent: '⊃',
  child: '⊂',
};

const DIR_LABEL: Record<Relation['dir'], string> = {
  forward: '单向',
  both: '双向',
  own: '归属',
};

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

function PencilIcon({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path
        d="M4 20 h4 L19 9 a2 2 0 0 0 -3 -3 L5 17 z M14 6 l3 3"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function RelationMenu({
  visible,
  nodeId,
  nodeLabel,
  relations,
  descEnabled,
  onClose,
  onDelete,
  onUpdateDesc,
}: Props) {
  const [editing, setEditing] = useState<Row | null>(null);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    relations.forEach((relation, index) => {
      const isFrom = relation.fromId === nodeId;
      const isTo = relation.toId === nodeId;
      if (!isFrom && !isTo) {
        return;
      }
      const other = isFrom ? relation.to : relation.from;
      let symbol = '';
      if (relation.dir === 'own') {
        symbol = isFrom ? SYMBOL.parent : SYMBOL.child;
      } else if (relation.dir === 'forward') {
        symbol = isFrom ? SYMBOL.out : SYMBOL.in;
      } else {
        symbol = SYMBOL.both;
      }
      out.push({
        key: `${relation.fromId}\u0000${relation.toId}\u0000${relation.dir}\u0000${index}`,
        symbol,
        other,
        desc: relation.desc,
        relation,
        canEditDesc: relation.dir !== 'own' && descEnabled,
      });
    });
    return out;
  }, [relations, nodeId, descEnabled]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>{nodeLabel} 的关系</Text>
          {rows.length === 0 ? (
            <Text style={styles.empty}>还没有关系。点节点旁的圆点拖到其他卡片即可创建。</Text>
          ) : (
            <ScrollView style={styles.scroll} bounces={false}>
              {rows.map(row => (
                <View key={row.key} style={styles.row}>
                  <Text style={styles.symbol}>{row.symbol}</Text>
                  <View style={styles.rowMain}>
                    <Text style={styles.other} numberOfLines={1}>
                      {row.other}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {DIR_LABEL[row.relation.dir]}
                      {row.desc ? ` · ${row.desc}` : ''}
                    </Text>
                  </View>
                  {row.canEditDesc ? (
                    <Pressable
                      onPress={() => setEditing(row)}
                      hitSlop={8}
                      accessibilityLabel="编辑描述"
                      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
                      <PencilIcon color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => onDelete(row.relation)}
                    hitSlop={8}
                    accessibilityLabel="删除关系"
                    style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
                    <TrashIcon color={colors.danger} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.done, pressed && styles.pressed]}>
            <Text style={styles.doneText}>完成</Text>
          </Pressable>
        </Pressable>
      </Pressable>

      <PromptDialog
        visible={editing !== null}
        title="关系描述"
        initialValue={editing?.desc ?? ''}
        placeholder="描述（可留空）"
        allowEmpty
        onConfirm={value => {
          if (editing) {
            onUpdateDesc(editing.relation, value);
          }
          setEditing(null);
        }}
        onCancel={() => setEditing(null)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '70%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
    paddingVertical: spacing.lg,
  },
  scroll: {
    marginTop: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  symbol: {
    width: 20,
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '800',
    textAlign: 'center',
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  other: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  iconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  done: {
    alignSelf: 'flex-end',
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  doneText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
});
