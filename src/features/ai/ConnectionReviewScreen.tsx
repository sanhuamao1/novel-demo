import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { NarrativeAction, NarrativeHint } from '../../components/NarrativeUI';
import { MarkdownBlock } from '../../components/MarkdownView';
import { getDb } from '../../db/db';
import { loadConnectionReview, saveConnectionReview, type ReviewState } from '../../db/repos/connectionReviews';
import type { ConnectionRef, ConnectionSuggestion } from '../../domain/narrative/connectionPlan';
import type { RootStackParamList } from '../../nav/types';
import { colors, radius, spacing } from '../../theme/tokens';

type Review = Awaited<ReturnType<typeof loadConnectionReview>>;

export function ConnectionReviewScreen() {
  const { params: { messageId, bookId } } = useRoute<RouteProp<RootStackParamList, 'ConnectionReview'>>();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [review, setReview] = useState<Review | null>(null);
  const [state, setState] = useState<ReviewState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const lock = useRef(false);
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const token = ++generation.current;
    try {
      const data = await loadConnectionReview(await getDb(), messageId, bookId);
      if (token !== generation.current) return;
      setReview(data); setState(data.state); setError(null);
    } catch (e) {
      if (token === generation.current) setError(e instanceof Error ? e.message : '加载失败。');
    }
  }, [messageId, bookId]);
  useEffect(() => {
    const counter = generation;
    setReview(null); setState(null); reload();
    return () => { counter.current++; };
  }, [reload]);

  const save = async (next: ReviewState, confirmKey?: string) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    const token = generation.current;
    try {
      await saveConnectionReview(await getDb(), { messageId, bookId, state: next, confirmKey });
      if (token === generation.current) await reload();
    } catch (e) {
      if (token === generation.current) setError(e instanceof Error ? e.message : '保存失败，请重试。');
    } finally {
      lock.current = false;
      // A reload increments the generation on success.
      if (token === generation.current || token + 1 === generation.current) setBusy(false);
    }
  };
  const move = (key: string, delta: number) => {
    if (!state) return;
    const order = [...state.order];
    const index = order.indexOf(key), target = index + delta;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    save({ ...state, order });
  };
  const edit = (s: ConnectionSuggestion, field: keyof ReviewState['edits'][string], value: string) => {
    setState(prev => prev && ({ ...prev, edits: { ...prev.edits, [s.key]: {
      ...(prev.edits[s.key] ?? { changeType: s.changeType, changeDescription: s.changeDescription,
        stateBefore: s.stateBefore, stateAfter: s.stateAfter, impact: s.impact }), [field]: value,
    } } }));
  };
  function label(ref: ConnectionRef): string {
    if (!review) return '';
    if (ref.kind === 'card') return review.titles[ref.id] ?? '卡片已删除或不可用';
    const receipt = review.saved.find(r => r.kind === 'draft' && r.local_key === ref.key);
    if (receipt) return receipt.item_id ? (review.titles[receipt.item_id] ?? '卡片不可用') : '已采纳卡片已删除';
    return (review.meta.items.find(c => c.draftKey === ref.key)?.title ?? '草稿不可用') + ' · 新草稿';
  }
  const fields = [
    ['changeType', '变化类型'], ['changeDescription', '变化说明'], ['stateBefore', '变化前'],
    ['stateAfter', '变化后'], ['impact', '影响'],
  ] as const;

  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      <BackButton onPress={() => navigation.goBack()} /><Text style={styles.title}>整理关联</Text>
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <NarrativeHint>顺序为各线内建议顺序。确认只建立叙事节点，不确认剧情发生或章节关联。</NarrativeHint>
      {error ? <View><Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <NarrativeAction label="重新加载" disabled={busy} onPress={() => reload()} /></View> : null}
      {!review || !state ? (!error && <ActivityIndicator color={colors.accent} />) : <>
        {!state.order.length && <NarrativeHint>暂无关联建议。</NarrativeHint>}
        {state.order.map((key, index) => {
          const s = review.meta.plan.suggestions.find(row => row.key === key);
          if (!s) return null;
          const receipt = review.saved.find(r => r.kind === 'beat' && r.local_key === key);
          const rejected = state.rejected.includes(key);
          const values = state.edits[key] ?? s;
          const open = expanded === key;
          const refs = [s.line, s.event];
          return <View key={key} style={styles.card}>
            <Text style={styles.heading}>{index + 1} · {label(s.line)}</Text>
            <Text style={styles.text}>{label(s.event)}</Text>
            <NarrativeHint>{receipt ? (receipt.beat_id ? '已确认' : '节点已删除') : rejected ? '已拒绝' :
              [values.stateBefore, values.stateAfter].filter(Boolean).join(' → ') || '待确认'}</NarrativeHint>
            <View style={[styles.actions, width < 360 && styles.narrow]}>
              <NarrativeAction label="上移" disabled={busy || index === 0} onPress={() => move(key, -1)} />
              <NarrativeAction label="下移" disabled={busy || index === state.order.length - 1} onPress={() => move(key, 1)} />
              {!receipt && !rejected && <NarrativeAction label={open ? '收起' : '查看与编辑'} disabled={busy}
                onPress={() => setExpanded(open ? null : key)} />}
            </View>
            {open && !receipt && !rejected && <>
              {refs.map((r, i) => r.kind === 'draft' && <View key={i}>
                <NarrativeHint>{i === 0 ? '叙事线草稿' : '事件草稿'}</NarrativeHint>
                <MarkdownBlock value={review.meta.items.find(c => c.draftKey === r.key)?.contentMd ?? '草稿不可用'} selectable />
                {i === 0 && <NarrativeHint>初态 · {review.meta.items.find(c => c.draftKey === r.key)?.initialState || '未填写'}</NarrativeHint>}
              </View>)}
              {fields.map(([field, title]) => <View key={field}>
                <NarrativeHint>{title}</NarrativeHint>
                <TextInput style={styles.input} value={values[field]} editable={!busy} multiline
                  accessibilityLabel={title} onChangeText={v => edit(s, field, v)} />
              </View>)}
              <NarrativeAction label="保存修改" disabled={busy} onPress={() => save(state)} />
            </>}
            {!receipt && <View style={styles.actions}>
              {rejected ? <NarrativeAction label="恢复" disabled={busy} onPress={() =>
                save({ ...state, rejected: state.rejected.filter(k => k !== key) })} /> : <>
                <NarrativeAction label={refs.some(r => r.kind === 'draft') ? '采纳并关联' : '确认关联'} disabled={busy}
                  onPress={() => save(state, key)} />
                <NarrativeAction label="拒绝" disabled={busy} onPress={() =>
                  save({ ...state, rejected: [...state.rejected, key] })} />
              </>}
            </View>}
          </View>;
        })}
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  title: { color: colors.text, fontSize: 20, fontWeight: '600' },
  content: { padding: spacing.lg, gap: spacing.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.lg, gap: spacing.sm },
  heading: { color: colors.text, fontSize: 17, fontWeight: '600' },
  text: { color: colors.text, fontSize: 16 },
  error: { color: colors.danger },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  narrow: { gap: 4 },
  input: { color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm, minHeight: 40 },
});
