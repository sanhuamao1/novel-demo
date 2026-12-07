import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { CategoryIcon } from '../../components/CategoryIcon';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { DeleteIcon } from '../../components/DeleteIcon';
import { IconPicker } from '../../components/IconPicker';
import { SaveIcon } from '../../components/SaveIcon';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import {
  countCardsByCategory,
  createCategory,
  deleteCategory,
  getCategory,
  updateCategory,
} from '../../db/repos/categories';
import { listPresets } from '../../db/repos/presets';
import { listByKind } from '../../db/repos/templates';
import type { CategoryRow, CategoryView, MdTemplateRow, PresetRow } from '../../db/types';
import { iconFor } from '../../lib/categoryIcon';
import { getCapability, listGeneratorCapabilities } from '../../lib/capabilities';
import type { LoreStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'CategoryEdit'>;
type Route = RouteProp<LoreStackParamList, 'CategoryEdit'>;

function CheckRow({
  label,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onToggle}
      style={[styles.checkRow, disabled && styles.checkRowDisabled]}>
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>
        {checked ? <Text style={styles.checkMark}>✓</Text> : null}
      </View>
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

export function CategoryEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { bookId } = useCurrentBook();
  const toast = useToast();
  const categoryId = route.params?.categoryId;

  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [templates, setTemplates] = useState<MdTemplateRow[]>([]);
  const [presets, setPresets] = useState<PresetRow[]>([]);
  const [cardCount, setCardCount] = useState(0);
  const [loading, setLoading] = useState(Boolean(categoryId));
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [view, setView] = useState<CategoryView>('card');
  const [enableRelation, setEnableRelation] = useState(false);
  const [relForward, setRelForward] = useState(false);
  const [relBoth, setRelBoth] = useState(false);
  const [relOwn, setRelOwn] = useState(false);
  const [relDesc, setRelDesc] = useState(false);
  const [cardTemplateId, setCardTemplateId] = useState<string | null>(null);
  const [cardGenCapability, setCardGenCapability] = useState<string | null>(null);
  const [cardGenPresetId, setCardGenPresetId] = useState<string | null>(null);

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false);
  const [generatorSheetOpen, setGeneratorSheetOpen] = useState(false);
  const [generatorPresetSheetOpen, setGeneratorPresetSheetOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!bookId) {
      setLoading(false);
      return;
    }
    const db = await getDb();
    const templateRows = await listByKind(db, 'skeleton');
    setTemplates(templateRows);
    setPresets(await listPresets(db, bookId));

    if (categoryId) {
      const cat = await getCategory(db, categoryId);
      if (cat) {
        setCategory(cat);
        setName(cat.name);
        setIcon(cat.icon);
        setView(cat.view);
        setEnableRelation(cat.enable_relation === 1);
        setRelForward(cat.rel_forward === 1);
        setRelBoth(cat.rel_both === 1);
        setRelOwn(cat.rel_own === 1);
        setRelDesc(cat.rel_desc === 1);
        setCardTemplateId(cat.card_template_id);
        setCardGenCapability(cat.card_gen_capability);
        setCardGenPresetId(cat.card_gen_preset_id);
      }
      const counts = await countCardsByCategory(db, bookId);
      setCardCount(counts[categoryId] ?? 0);
    }
    setLoading(false);
  }, [bookId, categoryId]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load category edit failed', error);
      setLoading(false);
    });
  }, [load]);

  const isPreset = category?.key != null;
  const isDocument = view === 'document';

  const templateName = useMemo(() => {
    if (!cardTemplateId) {
      return '无';
    }
    return templates.find(t => t.id === cardTemplateId)?.name ?? '无';
  }, [cardTemplateId, templates]);

  // Custom categories may only bind custom templates — built-in (preset)
  // skeletons are reserved for the preset categories.
  const templateItems: ActionSheetItem[] = [
    { label: '无（正文留空）', onPress: () => setCardTemplateId(null) },
    ...templates
      .filter(template => template.key === null)
      .map(template => ({
        label: template.name,
        onPress: () => setCardTemplateId(template.id),
      })),
  ];

  const generatorCapabilities = useMemo(() => listGeneratorCapabilities(), []);

  const generatorName = useMemo(() => {
    if (!cardGenCapability) {
      return '无（不启用 AI 生成）';
    }
    return getCapability(cardGenCapability)?.name ?? cardGenCapability;
  }, [cardGenCapability]);

  const generatorItems: ActionSheetItem[] = [
    { label: '无（不启用 AI 生成）', onPress: () => setCardGenCapability(null) },
    ...generatorCapabilities.map(item => ({
      label: item.name,
      onPress: () => setCardGenCapability(item.key),
    })),
  ];

  const generatorPresetName = useMemo(() => {
    if (!cardGenPresetId) {
      return '无（用默认能力）';
    }
    return presets.find(preset => preset.id === cardGenPresetId)?.name ?? '无';
  }, [cardGenPresetId, presets]);

  const generatorPresetItems: ActionSheetItem[] = [
    { label: '无（用默认能力）', onPress: () => setCardGenPresetId(null) },
    // Presets are self-contained now (output auto), so any preset can be bound
    // as a category's custom generator.
    ...presets.map(preset => ({
      label: preset.name,
      onPress: () => setCardGenPresetId(preset.id),
    })),
  ];

  const handleSave = useCallback(async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.info('分类名称不能为空。');
      return;
    }
    if (!bookId || saving) {
      return;
    }

    // Guard card → document conversion with more than one card.
    if (category && category.view === 'card' && view === 'document' && cardCount > 1) {
      toast.info(`该分类已有 ${cardCount} 张卡片，不能改为单篇文档。`);
      return;
    }

    setSaving(true);
    try {
      const db = await getDb();
      if (category) {
        // Relations only apply to card-list categories; document categories
        // always persist as relation-off.
        const relationsOn = !isDocument && enableRelation;
        await updateCategory(db, category.id, {
          name: trimmed,
          icon,
          ...(isPreset ? {} : { view }),
          enable_relation: relationsOn ? 1 : 0,
          rel_forward: relationsOn && relForward ? 1 : 0,
          rel_both: relationsOn && relBoth ? 1 : 0,
          rel_own: relationsOn && relOwn ? 1 : 0,
          rel_desc: relationsOn && relDesc ? 1 : 0,
          card_template_id: cardTemplateId,
          card_gen_capability: isDocument ? null : cardGenCapability,
          card_gen_preset_id: isDocument ? null : cardGenPresetId,
        });
      } else {
        await createCategory(db, {
          bookId,
          name: trimmed,
          icon,
          view,
          templateId: cardTemplateId,
          generatorCapability: isDocument ? null : cardGenCapability,
          generatorPresetId: isDocument ? null : cardGenPresetId,
        });
      }
      navigation.goBack();
    } catch (error) {
      console.log('[Moxia] save category failed', error);
      toast.error('保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }, [
    name,
    bookId,
    saving,
    category,
    view,
    isDocument,
    cardCount,
    icon,
    isPreset,
    enableRelation,
    relForward,
    relBoth,
    relOwn,
    relDesc,
    cardTemplateId,
    cardGenCapability,
    cardGenPresetId,
    navigation,
    toast,
  ]);

  const handleDelete = useCallback(async () => {
    if (!category) {
      return;
    }
    const db = await getDb();
    await deleteCategory(db, category.id);
    setDeleting(false);
    navigation.goBack();
  }, [category, navigation]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!bookId) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.muted}>没有打开的作品。</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>{category ? '编辑分类' : '新建分类'}</Text>
        {category && !isPreset ? (
          <Pressable
            onPress={() => setDeleting(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="删除分类">
            <DeleteIcon color={colors.danger} size={22} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={handleSave}
          disabled={saving}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="保存分类"
          style={saving ? styles.headerIconDisabled : undefined}>
          <SaveIcon color={colors.accent} size={22} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>名称</Text>
        <TextField value={name} onChangeText={setName} placeholder="分类名称" />

        <Text style={styles.label}>图标</Text>
        <Pressable onPress={() => setIconPickerOpen(true)} style={styles.iconRow}>
          <CategoryIcon
            name={iconFor({ icon })}
            size={30}
            color={colors.text}
          />
          <Text style={styles.iconHint}>选择图标</Text>
        </Pressable>

        <Text style={styles.label}>视图</Text>
        <View style={styles.segmentRow}>
          {(['card', 'document'] as CategoryView[]).map(option => {
            const active = view === option;
            return (
              <Pressable
                key={option}
                disabled={isPreset}
                onPress={() => setView(option)}
                style={[
                  styles.segment,
                  active && styles.segmentActive,
                  isPreset && styles.segmentDisabled,
                ]}>
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {option === 'card' ? '卡片列表' : '单篇文档'}
                </Text>
              </Pressable>
            );
          })}
        </View>


        {isDocument ? null : (
          <>
            <Text style={styles.label}>关系</Text>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>开启关系</Text>
              <Switch
                value={enableRelation}
                onValueChange={setEnableRelation}
                trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                thumbColor={colors.text}
              />
            </View>
            <CheckRow
              label="单向 A → B"
              checked={relForward}
              disabled={!enableRelation}
              onToggle={() => setRelForward(v => !v)}
            />
            <CheckRow
              label="双向 A — B"
              checked={relBoth}
              disabled={!enableRelation}
              onToggle={() => setRelBoth(v => !v)}
            />
            <CheckRow
              label="归属 A > B（父级包含子级）"
              checked={relOwn}
              disabled={!enableRelation}
              onToggle={() => setRelOwn(v => !v)}
            />
            <CheckRow
              label="关系描述"
              checked={relDesc}
              disabled={!enableRelation}
              onToggle={() => setRelDesc(v => !v)}
            />
          </>
        )}

        <Text style={styles.label}>卡片模板</Text>
        {isPreset ? (
          <View style={[styles.pickerRow, styles.pickerRowDisabled]}>
            <Text style={styles.pickerValue}>{templateName}</Text>
          </View>
        ) : (
          <Pressable onPress={() => setTemplateSheetOpen(true)} style={styles.pickerRow}>
            <Text style={styles.pickerValue}>{templateName}</Text>
            <Text style={styles.pickerChevron}>▾</Text>
          </Pressable>
        )}

        {isDocument ? null : (
          <>
            <Text style={styles.label}>生成能力（分类页「AI 生成」用）</Text>
            <Pressable onPress={() => setGeneratorSheetOpen(true)} style={styles.pickerRow}>
              <Text style={styles.pickerValue}>{generatorName}</Text>
              <Text style={styles.pickerChevron}>▾</Text>
            </Pressable>

            <Text style={styles.label}>生成预设（可选，覆盖默认能力）</Text>
            <Pressable
              onPress={() => setGeneratorPresetSheetOpen(true)}
              style={styles.pickerRow}>
              <Text style={styles.pickerValue}>{generatorPresetName}</Text>
              <Text style={styles.pickerChevron}>▾</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <IconPicker
        visible={iconPickerOpen}
        value={icon}
        onSelect={setIcon}
        onClose={() => setIconPickerOpen(false)}
      />

      <ActionSheet
        visible={templateSheetOpen}
        title="卡片模板"
        items={templateItems}
        onClose={() => setTemplateSheetOpen(false)}
      />

      <ActionSheet
        visible={generatorSheetOpen}
        title="生成能力"
        items={generatorItems}
        onClose={() => setGeneratorSheetOpen(false)}
      />

      <ActionSheet
        visible={generatorPresetSheetOpen}
        title="生成预设"
        items={generatorPresetItems}
        onClose={() => setGeneratorPresetSheetOpen(false)}
      />

      <ConfirmDialog
        visible={deleting}
        title={`删除「${category?.name ?? ''}」？`}
        message="该自定义分类下的卡片与关系文本将被一并删除，无法恢复。"
        confirmLabel="删除"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleting(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  muted: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  headerIconDisabled: {
    opacity: 0.5,
  },
  content: {
    paddingHorizontal: spacing.lg,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  iconPreview: {
    fontSize: 26,
  },
  iconHint: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segment: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segmentActive: {
    backgroundColor: colors.accent,
  },
  segmentDisabled: {
    opacity: 0.6,
  },
  segmentText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: colors.onAccent,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  switchLabel: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  checkRowDisabled: {
    opacity: 0.4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkMark: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  checkLabel: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pickerRowDisabled: {
    opacity: 0.6,
  },
  pickerValue: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  pickerChevron: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
});
