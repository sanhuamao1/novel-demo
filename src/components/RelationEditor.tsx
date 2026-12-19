import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { ItemSelector, type SelectedItem } from './ItemSelector';
import { TextField } from './TextField';
import { useToast } from './Toast';
import { getDb } from '../db/db';
import { createRelation, updateRelation } from '../db/repos/relations';
import type {
  LoreRelationWithPosition,
  RelationDirection,
} from '../db/types';
import {
  RELATION_DIRECTION_LABEL,
  RELATION_DIRECTION_SYMBOL,
  RELATION_DIRECTION_VALUES,
  otherEndpoint,
} from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  visible: boolean;
  bookId: string;
  currentItemId: string;
  currentItemTitle: string;
  relation: LoreRelationWithPosition | null;
  onClose: () => void;
  onSaved: () => void;
};

export function RelationEditor({
  visible,
  bookId,
  currentItemId,
  currentItemTitle,
  relation,
  onClose,
  onSaved,
}: Props) {
  const toast = useToast();
  const [otherId, setOtherId] = useState('');
  const [otherTitle, setOtherTitle] = useState('');
  const [otherCategoryName, setOtherCategoryName] = useState('');
  const [direction, setDirection] = useState<RelationDirection>('directed');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    if (relation) {
      setOtherId(otherEndpoint(relation));
      setOtherTitle(
        relation.position === 'source' ? relation.target_title : relation.source_title,
      );
      setOtherCategoryName(
        relation.position === 'source'
          ? relation.target_category_name
          : relation.source_category_name,
      );
      setDirection(relation.direction);
      setDescription(relation.description);
      setNote(relation.note ?? '');
    } else {
      setOtherId('');
      setOtherTitle('');
      setOtherCategoryName('');
      setDirection('directed');
      setDescription('');
      setNote('');
    }
    setPickerOpen(false);
  }, [visible, relation]);

  // Editing keeps the current item's endpoint position; only the other card moves.
  const currentIsTarget = relation?.position === 'target';
  const sourceTitle = currentIsTarget ? otherTitle || '…' : currentItemTitle;
  const targetTitle = currentIsTarget ? currentItemTitle : otherTitle || '…';

  const handlePick = (item: SelectedItem) => {
    setOtherId(item.id);
    setOtherTitle(item.title);
    setOtherCategoryName(item.categoryName);
  };

  const handleSave = async () => {
    if (saving) {
      return;
    }
    if (!otherId) {
      toast.info('请选择关联卡片。');
      return;
    }
    setSaving(true);
    try {
      const db = await getDb();
      const sourceItemId = currentIsTarget ? otherId : currentItemId;
      const targetItemId = currentIsTarget ? currentItemId : otherId;
      if (relation) {
        await updateRelation(db, relation.id, {
          sourceItemId,
          targetItemId,
          direction,
          description,
          note: note.trim() || null,
        });
      } else {
        await createRelation(db, {
          sourceItemId,
          targetItemId,
          direction,
          description,
          note: note.trim() || null,
        });
      }
      onSaved();
      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(message || '保存关联失败。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={onClose}
        handle
        keyboardAvoiding
        style={styles.sheet}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.title}>{relation ? '编辑关联' : '添加关联'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={styles.close}>关闭</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>关联卡片</Text>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={styles.pickerRow}>
            {otherTitle ? (
              <View style={styles.pickerValueWrap}>
                <Text style={styles.pickerValue} numberOfLines={1}>
                  {otherTitle}
                </Text>
                {otherCategoryName ? (
                  <Text style={styles.pickerCategory}>{otherCategoryName}</Text>
                ) : null}
              </View>
            ) : (
              <Text style={styles.placeholder}>选择一张卡片</Text>
            )}
            <Text style={styles.pickerChevron}>▾</Text>
          </Pressable>
          <Text style={styles.preview}>
            {sourceTitle} {RELATION_DIRECTION_SYMBOL[direction]} {targetTitle}
          </Text>

          <Text style={styles.label}>关系方向</Text>
          <View style={styles.directionRow}>
            {RELATION_DIRECTION_VALUES.map(value => {
              const active = value === direction;
              return (
                <Pressable
                  key={value}
                  onPress={() => setDirection(value)}
                  style={[styles.directionPill, active && styles.directionPillActive]}>
                  <Text
                    style={[
                      styles.directionText,
                      active && styles.directionTextActive,
                    ]}>
                    {RELATION_DIRECTION_LABEL[value]} {RELATION_DIRECTION_SYMBOL[value]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>关系描述</Text>
          <TextField
            value={description}
            onChangeText={setDescription}
            placeholder="例如：隶属于、师徒、对立"
          />
          {!description.trim() ? (
            <Text style={styles.hint}>建议填写关系描述</Text>
          ) : null}

          <Text style={styles.label}>补充说明</Text>
          <TextField
            value={note}
            onChangeText={setNote}
            placeholder="可选"
            multiline
            multilineHeight={72}
          />

          <Button
            label={saving ? '保存中…' : '保存'}
            onPress={() => {
              handleSave().catch(error => console.log('[Moxia] save relation failed', error));
            }}
            disabled={saving}
            style={styles.saveButton}
          />
        </ScrollView>
      </BottomSheet>

      <ItemSelector
        visible={pickerOpen}
        bookId={bookId}
        excludeItemId={currentItemId}
        selectedId={otherId}
        onSelect={handlePick}
        onClose={() => setPickerOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  close: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  pickerValueWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pickerValue: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
    flexShrink: 1,
  },
  pickerCategory: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  placeholder: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  pickerChevron: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  preview: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
    marginTop: spacing.sm,
  },
  directionRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  directionPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  directionPillActive: {
    backgroundColor: colors.accent,
  },
  directionText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  directionTextActive: {
    color: colors.onAccent,
  },
  hint: {
    color: colors.warning,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  saveButton: {
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
});
