import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Path } from 'react-native-svg';
import { getDb } from '../db/db';
import { deleteRelation, listRelationsByItem } from '../db/repos/relations';
import type { LoreItemRow, LoreRelationWithPosition } from '../db/types';
import { otherEndpoint, relationTitleLine } from '../lib/relations';
import { colors, fontSize, spacing } from '../theme/tokens';
import { BottomSheet } from './BottomSheet';
import { RelationEditor } from './RelationEditor';
import { useToast } from './Toast';

type Props = {
  item: LoreItemRow;
  onOpenItem: (id: string) => void;
};

type Panel = 'closed' | 'list' | 'add' | LoreRelationWithPosition;

export function RelationButton({ item, onOpenItem }: Props) {
  const toast = useToast();
  const focused = useIsFocused();
  const { height } = useWindowDimensions();
  const [panel, setPanel] = useState<Panel>('closed');
  const [rows, setRows] = useState<LoreRelationWithPosition[]>([]);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  const count = rows.length;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    getDb()
      .then(db => listRelationsByItem(db, item.id))
      .then(result => {
        if (active) setRows(result);
      })
      .catch(() => {
        if (active) toast.error('加载关联失败。');
      });
    return () => { active = false; };
  }, [focused, item.id, revision, toast]);

  function confirmRemove(row: LoreRelationWithPosition) {
    Alert.alert('解除关联？', relationTitleLine(row) + '\n两张卡片都会保留。', [
      { text: '取消', style: 'cancel' },
      {
        text: '解除关联',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteRelation(await getDb(), row.id);
            refresh();
          } catch {
            toast.error('解除关联失败。');
          }
        },
      },
    ]);
  }

  function showActions(row: LoreRelationWithPosition) {
    Alert.alert(relationTitleLine(row), row.description, [
      { text: '编辑关联', onPress: () => setPanel(row) },
      { text: '解除关联', style: 'destructive', onPress: () => confirmRemove(row) },
      { text: '取消', style: 'cancel' },
    ]);
  }

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`关联关系，${count} 条`}
        hitSlop={6} style={styles.button} onPress={() => setPanel('list')}>
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path fill="none" stroke={count ? colors.accent : colors.textMuted}
            strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
            d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </Svg>
        {count > 0 && <Text style={styles.badge}>{count > 99 ? '99+' : count}</Text>}
      </Pressable>
      {panel === 'list' && (
        <BottomSheet visible handle onClose={() => setPanel('closed')}>
          <View style={styles.header}>
            <Text style={styles.heading}>关联关系（{count}）</Text>
            <Pressable accessibilityRole="button" onPress={() => setPanel('add')} hitSlop={8}>
              <Text style={styles.add}>＋ 添加</Text>
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: height * 0.6 }}>
            {!count && <Text style={styles.empty}>暂无关联</Text>}
            {rows.map(row => {
              const category = row.position === 'source' ? row.target_category_name : row.source_category_name;
              return (
                <View key={row.id} style={styles.row}>
                  <Pressable style={styles.main} accessibilityRole="button"
                    onPress={() => {
                      setPanel('closed');
                      onOpenItem(otherEndpoint(row));
                    }}>
                    <Text style={styles.meta}>{[category, row.description].filter(Boolean).join(' · ')}</Text>
                    <Text style={styles.title}>{relationTitleLine(row)}</Text>
                    {!!row.note && <Text style={styles.meta} numberOfLines={2}>{row.note}</Text>}
                  </Pressable>
                  <Pressable onPress={() => showActions(row)} accessibilityRole="button"
                    accessibilityLabel={`管理关联，${relationTitleLine(row)}`} style={styles.more}>
                    <Text style={styles.heading}>⋯</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </BottomSheet>
      )}
      {(panel === 'add' || typeof panel === 'object') && (
        <RelationEditor visible bookId={item.book_id} currentItemId={item.id}
          currentItemTitle={item.title} relation={panel === 'add' ? null : panel}
          onClose={() => setPanel('list')} onSaved={refresh} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  button: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute', top: -4, right: -6, minWidth: 16, lineHeight: 16,
    paddingHorizontal: 3, borderRadius: 8, overflow: 'hidden', textAlign: 'center',
    fontSize: 10, fontWeight: '700', color: colors.onAccent, backgroundColor: colors.accent,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.md },
  heading: { color: colors.text, fontSize: fontSize.lg, fontWeight: '700' },
  add: { color: colors.accent, fontSize: fontSize.sm, fontWeight: '600' },
  empty: { color: colors.textMuted, paddingVertical: spacing.xl, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  main: { flex: 1, gap: spacing.xs, paddingVertical: spacing.md },
  title: { color: colors.text, fontSize: fontSize.md, fontWeight: '600' },
  meta: { color: colors.textMuted, fontSize: fontSize.sm },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
