import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { BottomSheet } from './BottomSheet';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export const STORY_LABEL = { not_started: '未发生', in_progress: '进行中', completed: '已发生' } as const;

export function NarrativeSection({ title, children }: { title: string; children: ReactNode }) {
  return <View style={styles.section}><Text style={styles.heading}>{title}</Text>{children}</View>;
}
export function NarrativeHint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}
export function NarrativeAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.action, (pressed || disabled) && styles.dim]}>
    <Text style={styles.actionText}>{label}</Text>
  </Pressable>;
}
export function NarrativeRow({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return <View style={styles.row}>
    <View style={styles.rowText}><Text style={styles.text}>{title}</Text>{detail ? <Text style={styles.hint}>{detail}</Text> : null}</View>
    <View style={styles.rowActions}>{children}</View>
  </View>;
}

/** Ignore results after unmount or when the requested target changes. */
export function useNarrativeLoad<T>(load: () => Promise<T>) {
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    load().then(value => { if (active) setData(value); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : '加载失败。'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load, version]);
  return { data, error, loading, reload };
}

export function useNarrativeMutation(reload: () => void) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutate = useCallback(async (work: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try { await work(); reload(); }
    catch (e) { setError(e instanceof Error ? e.message : '操作失败，请重试。'); }
    finally { lock.current = false; setBusy(false); }
  }, [reload]);
  return { mutate, busy, error };
}

export function NarrativeLoadState({ loading, error, retry }: { loading: boolean; error: string | null; retry: () => void }) {
  if (loading) return <ActivityIndicator color={colors.accent} />;
  if (!error) return null;
  return <View><NarrativeHint>{error}</NarrativeHint><NarrativeAction label="重试" onPress={retry} /></View>;
}

export type PickerRow = { id: string; title: string; detail?: string };
export function NarrativePicker({ visible, title, rows, selected, busy, error, onSelect, onClose, onNew, onOpen, onRole, onRetry, emptyText }: {
  visible: boolean; title: string; rows: PickerRow[]; selected?: string[]; busy?: boolean; error?: string | null;
  onSelect: (id: string) => void; onClose: () => void; onNew?: () => void; onOpen?: (id: string) => void;
  onRole?: (id: string) => void; onRetry?: () => void; emptyText?: string;
}) {
  const [query, setQuery] = useState('');
  const { height } = useWindowDimensions();
  useEffect(() => { if (!visible) setQuery(''); }, [visible]);
  const term = query.trim().toLowerCase();
  const shown = rows.filter(row => !term || (row.title + ' ' + (row.detail ?? '')).toLowerCase().includes(term));
  return <BottomSheet visible={visible} onClose={onClose} handle keyboardAvoiding>
    <View style={styles.sheetContent}>
      <NarrativeRow title={title}><NarrativeAction label="关闭" onPress={onClose} /></NarrativeRow>
      <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="搜索名称或分类"
        placeholderTextColor={colors.textMuted} />
      {error ? <NarrativeHint>{error}</NarrativeHint> : null}
      {error && onRetry ? <NarrativeAction label="重试" onPress={onRetry} /> : null}
      {busy && !rows.length ? <ActivityIndicator color={colors.accent} /> : null}
      <ScrollView keyboardShouldPersistTaps="handled" style={[styles.sheetScroll, { maxHeight: Math.min(340, height * 0.42) }]}>
        {!shown.length && !busy && !error ? (
          <NarrativeHint>{term || !emptyText ? '没有匹配的结果。' : emptyText}</NarrativeHint>
        ) : null}
        {shown.map(row => <NarrativeRow key={row.id} title={row.title} detail={row.detail}>
          {onRole && selected?.includes(row.id) && <NarrativeAction label="角色" onPress={() => onRole(row.id)} />}
          {onOpen ? <NarrativeAction label="查看" onPress={() => onOpen(row.id)} /> : null}
          <Pressable accessibilityRole="button" disabled={busy}
            accessibilityState={{ selected: selected?.includes(row.id) ?? false, disabled: !!busy }} onPress={() => onSelect(row.id)}
            style={styles.action}>
            <Text style={styles.actionText}>{selected ? selected.includes(row.id) ? '解除' : '＋ 关联' : '选择'}</Text>
          </Pressable>
        </NarrativeRow>)}
      </ScrollView>
      {onNew ? <NarrativeAction label="＋ 新建事件" disabled={busy} onPress={onNew} /> : null}
    </View>
  </BottomSheet>;
}

export function NarrativeForm({ visible, title, fields, onSave, onClose }: {
  visible: boolean; title: string; fields: { key: string; label: string; value: string }[];
  onSave: (values: Record<string, string>) => Promise<void>; onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const { height } = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (visible) {
      setValues(Object.fromEntries(fields.map(f => [f.key, f.value])));
      setError(null);
    }
    // Fields are captured when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const save = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { await onSave(values); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : '保存失败。'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <BottomSheet visible={visible} onClose={() => { if (!busy) onClose(); }} handle keyboardAvoiding>
    <View style={styles.sheetContent}>
      <Text style={styles.heading}>{title}</Text>
      <ScrollView style={[styles.sheetScroll, { maxHeight: Math.min(340, height * 0.48) }]} keyboardShouldPersistTaps="handled">
        {fields.map(f => <View key={f.key} style={styles.field}>
          <Text style={styles.text}>{f.label}</Text>
          <TextInput accessibilityLabel={fields.length === 1 ? title : f.label} multiline style={[styles.input, styles.multiline]} value={values[f.key] ?? ''}
            onChangeText={value => setValues(v => ({ ...v, [f.key]: value }))}
            placeholder={f.label} placeholderTextColor={colors.textMuted} />
        </View>)}
      </ScrollView>
      {error ? <NarrativeHint>{error}</NarrativeHint> : null}
      <View style={styles.rowActions}>
        <NarrativeAction label="取消" disabled={busy} onPress={onClose} />
        <NarrativeAction label={busy ? '保存中…' : '保存'} disabled={busy} onPress={() => { save(); }} />
      </View>
    </View>
  </BottomSheet>;
}

export const narrativeStyles = StyleSheet.create({
  page: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
});
const styles = StyleSheet.create({
  section: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.lg, fontWeight: '700' },
  text: { color: colors.text, fontSize: fontSize.md },
  hint: { color: colors.textMuted, fontSize: fontSize.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, flexWrap: 'wrap' },
  rowText: { flex: 1, minWidth: 100, gap: 2 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  action: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  actionText: { color: colors.accent, fontSize: fontSize.sm, fontWeight: '700' },
  dim: { opacity: 0.55 },
  sheetContent: { gap: spacing.sm },
  sheetScroll: { maxHeight: 340, flexGrow: 0 },
  input: { color: colors.text, backgroundColor: colors.bg, borderRadius: radius.sm, padding: spacing.md, fontSize: fontSize.md },
  multiline: { minHeight: 65, textAlignVertical: 'top' },
  field: { gap: spacing.xs, marginBottom: spacing.sm },
});
