import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, spacing } from '../../theme/tokens';
import { getDb } from '../../db/db';
import { CATEGORY } from '../../lib/keys';
import { confirmEventCompleted, confirmEventStarted, getEventDetails, undoEventCompleted, undoEventStarted } from '../../db/repos/eventDetails';
import { listEventChapters } from '../../db/repos/eventChapters';
import { addNarrativeSubject, getNarrativeDetails, listNarrativeSubjects, removeNarrativeSubject, setNarrativeInitialState, updateNarrativeSubjectRole } from '../../db/repos/narrativeDetails';
import { createNarrativeBeat, deleteNarrativeBeat, listNarrativeBeats, listNarrativeBeatsByEvent, reorderNarrativeBeats, updateNarrativeBeat } from '../../db/repos/narrativeBeats';
import { listNarrativeCardOptions } from '../../db/repos/narrativeCatalog';
import type { NarrativeBeatView } from '../../db/types';
import { PropertyGroup, PropertyRow } from '../../components/PropertyRow';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { NarrativeBoundaryPanel } from '../../components/NarrativeBoundaryPanel';
import { NarrativeTimeline } from '../../components/NarrativeTimeline';
import { NarrativeAction, NarrativeForm, NarrativeHint, NarrativeLoadState, NarrativePicker, NarrativeRow, NarrativeSection, narrativeStyles, STORY_LABEL, useNarrativeLoad, useNarrativeMutation } from '../../components/NarrativeUI';

const beatFields = [
  ['changeType', '变化类型'], ['changeDescription', '变化说明'], ['stateBefore', '变化前状态'],
  ['stateAfter', '变化后状态'],
] as const;
type LineProps = { id: string; bookId: string };

export function NarrativeLineContent({ id, bookId, categoryName, planning, onOpen }: LineProps & {
  categoryName: string; planning: ReactNode; onOpen: (id: string) => void;
}) {
  const [tab, setTab] = useState('基础规划');
  return <View style={narrativeStyles.page}>
    <View style={styles.tabs}>
      {['基础规划', '剧情进展'].map(label => {
        const selected = tab === label;
        return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected }}
          style={[styles.tab, selected && styles.selected]} onPress={() => setTab(label)}>
          <Text style={[styles.label, selected && styles.active]}>{label}</Text>
        </Pressable>;
      })}
    </View>
    <ScrollView key={tab} contentContainerStyle={narrativeStyles.content}>
      {tab === '剧情进展' ? <LineProgress id={id} bookId={bookId} onOpen={onOpen} /> : <>
        <PropertyGroup>
          <PropertyRow label="类型" value={categoryName} />
          <NarrativeBasics id={id} bookId={bookId} onOpen={onOpen} />
        </PropertyGroup>
        {planning ? <NarrativeSection title="发展规划">{planning}</NarrativeSection> : null}
      </>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', marginBottom: spacing.md },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md },
  selected: { borderBottomWidth: 2, borderColor: colors.accent },
  label: { fontSize: fontSize.md, color: colors.textMuted, fontWeight: '600' },
  active: { color: colors.accent },
});

export function NarrativeBasics({ id, bookId, onOpen, onChanged }: LineProps & {
  onOpen?: (id: string) => void; onChanged?: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [form, setForm] = useState<{ itemId?: string; value: string } | null>(null);
  const load = useCallback(async () => {
    const db = await getDb();
    const [details, subjects] = await Promise.all([
      getNarrativeDetails(db, id),
      listNarrativeSubjects(db, id),
    ]);
    return { initial: details?.initial_state ?? '', subjects };
  }, [id]);
  const resource = useNarrativeLoad(load);
  const options = useNarrativeLoad(useCallback(async () =>
    picking ? listNarrativeCardOptions(await getDb(), bookId) : [], [bookId, picking]));
  const changed = () => {
    onChanged?.();
    resource.reload();
  };
  const action = useNarrativeMutation(changed);
  if (!resource.data && !picking) return <NarrativeLoadState {...resource} retry={resource.reload} />;
  const data = resource.data ?? { initial: '', subjects: [] };
  const subjectIds = data.subjects.map(s => s.item_id);
  const field = form?.itemId ? '对象角色' : '初始状态';
  return <>
    <PropertyRow label="主要对象" value={data.subjects.map(s => s.item_title).join('、')}
      placeholder="选择人物" onPress={() => setPicking(true)} />
    <PropertyRow label="初始状态" value={data.initial} multiline
      placeholder="填写故事起点" onPress={() => setForm({ value: data.initial })} />
    <NarrativePicker visible={picking} title="选择人物" selected={subjectIds}
      emptyText="请先在「设定 → 人物」中创建人物卡。"
      rows={[
        ...data.subjects.map(s => ({ id: s.item_id, title: s.item_title, detail: s.role || s.category_name })),
        ...(options.data ?? []).filter(c => c.key === CATEGORY.character && !subjectIds.includes(c.id))
          .map(c => ({ id: c.id, title: c.title, detail: c.category })),
      ]}
      onOpen={onOpen && (itemId => { setPicking(false); onOpen(itemId); })}
      onRole={itemId => {
        setPicking(false);
        setForm({ itemId, value: data.subjects.find(s => s.item_id === itemId)?.role ?? '' });
      }}
      busy={action.busy || options.loading || resource.loading}
      error={resource.error || options.error || action.error} onRetry={resource.error ? resource.reload : options.reload}
      onSelect={itemId => {
        if (subjectIds.includes(itemId)) {
          setPicking(false);
          setRemoving(itemId);
          return;
        }
        action.mutate(async () => addNarrativeSubject(await getDb(), { lineId: id, itemId }));
      }} onClose={() => setPicking(false)} />
    <NarrativeForm visible={!!form} title={field}
      fields={[{
        key: 'value',
        label: form?.itemId ? '这个对象在本线中的角色' : '故事开始时，这条线处于什么状态？',
        value: form?.value ?? '',
      }]}
      onClose={() => setForm(null)} onSave={async ({ value }) => {
        if (!form || value.trim() === form.value) return;
        const db = await getDb();
        if (form.itemId) await updateNarrativeSubjectRole(db, id, form.itemId, value);
        else await setNarrativeInitialState(db, id, value);
        changed();
      }} />
    {!picking && action.error ? <NarrativeHint>{action.error}</NarrativeHint> : null}
    <ConfirmDialog visible={!!removing} title="移除主要对象？" message="将同时移除该对象在这条线中的角色。" confirmLabel="移除"
      onCancel={() => setRemoving(null)} onConfirm={() => {
        if (removing) action.mutate(async () => removeNarrativeSubject(await getDb(), id, removing));
        setRemoving(null);
      }} />
  </>;
}

function LineProgress({ id, bookId, onOpen }: LineProps & { onOpen: (id: string) => void }) {
  const load = useCallback(async () => {
    const db = await getDb();
    const [details, beats, cards] = await Promise.all([
      getNarrativeDetails(db, id), listNarrativeBeats(db, id), listNarrativeCardOptions(db, bookId),
    ]);
    return { initial: details?.initial_state ?? '', beats, cards };
  }, [id, bookId]);
  const resource = useNarrativeLoad(load);
  const action = useNarrativeMutation(resource.reload);
  const [picker, setPicker] = useState(false);
  const [form, setForm] = useState<{ eventId: string; beat?: NarrativeBeatView } | null>(null);
  const [remove, setRemove] = useState<string | null>(null);
  const data = resource.data;
  if (!data) return <NarrativeLoadState {...resource} retry={resource.reload} />;
  const move = (index: number, delta: number) => {
    const ids = data.beats.map(b => b.id);
    if (index + delta < 0 || index + delta >= ids.length) return;
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    action.mutate(async () => reorderNarrativeBeats(await getDb(), id, ids));
  };
  const beat = form?.beat;
  const values = {
    changeType: beat?.change_type ?? '', changeDescription: beat?.change_description ?? '',
    stateBefore: beat?.state_before ?? data.beats.at(-1)?.state_after ?? data.initial,
    stateAfter: beat?.state_after ?? '',
  };
  return <>
    {action.error ? <NarrativeHint>{action.error}</NarrativeHint> : null}
    <NarrativeBoundaryPanel bookId={bookId} lineId={id} initialState={data.initial} />
    <NarrativeTimeline beats={data.beats} busy={action.busy} onOpen={onOpen} onMove={move}
      onEdit={b => setForm({ eventId: b.event_id, beat: b })}
      onRemove={setRemove} onAdd={() => setPicker(true)} />
    <NarrativePicker visible={picker} title="选择事件"
      rows={data.cards.filter(c => c.key === 'event' && !data.beats.some(b => b.event_id === c.id))
        .map(c => ({ id: c.id, title: c.title, detail: c.category }))}
      onSelect={eventId => { setPicker(false); setForm({ eventId }); }} onClose={() => setPicker(false)} />
    <NarrativeForm visible={!!form} title="编辑事件变化"
      fields={beatFields.map(([key, label]) => ({ key, label, value: values[key] }))}
      onClose={() => setForm(null)} onSave={async v => {
        if (!form) return;
        const db = await getDb();
        if (beat) await updateNarrativeBeat(db, beat.id, v);
        else await createNarrativeBeat(db, { lineId: id, eventId: form.eventId, ...v });
        resource.reload();
      }} />
    <ConfirmDialog visible={!!remove} title="解除关联？" message="仅移除关联，卡片会保留。" confirmLabel="解除" destructive
      onCancel={() => setRemove(null)} onConfirm={() => {
        if (remove) action.mutate(async () => deleteNarrativeBeat(await getDb(), remove));
        setRemove(null);
      }} />
  </>;
}

export function EventCardContent({ id, body, onOpen, onChapter }: {
  id: string; body: ReactNode; onOpen: (id: string) => void; onChapter: (id: string) => void;
}) {
  const load = useCallback(async () => {
    const db = await getDb();
    const [details, chapters, lines] = await Promise.all([
      getEventDetails(db, id), listEventChapters(db, id), listNarrativeBeatsByEvent(db, id),
    ]);
    if (!details) throw new Error('事件进度记录不存在。');
    return { details, chapters, lines };
  }, [id]);
  const resource = useNarrativeLoad(load);
  const action = useNarrativeMutation(resource.reload);
  const [confirm, setConfirm] = useState<'start' | 'complete' | 'undo_start' | 'undo_complete' | null>(null);
  const [completionChapter, setCompletionChapter] = useState<string | null>(null);
  const data = resource.data;
  const titleFor = (chapterId: string | null) => data?.chapters.find(c => c.chapter_id === chapterId)?.chapter_title ?? '待确认';
  const apply = (chapterId?: string) => {
    const operation = confirm; setConfirm(null);
    action.mutate(async () => {
      const db = await getDb();
      if (operation === 'start' && chapterId) await confirmEventStarted(db, id, chapterId);
      if (operation === 'complete' && chapterId) await confirmEventCompleted(db, id, chapterId);
      if (operation === 'undo_start') await undoEventStarted(db, id);
      if (operation === 'undo_complete') await undoEventCompleted(db, id);
    });
  };
  return <ScrollView contentContainerStyle={narrativeStyles.content}>
    <NarrativeLoadState loading={resource.loading} error={resource.error} retry={resource.reload} />
    {action.error ? <NarrativeHint>{action.error}</NarrativeHint> : null}
    {data ? <>
      <NarrativeSection title={'剧情状态 · ' + STORY_LABEL[data.details.story_status]}>
        <NarrativeHint>已确认开始 · {titleFor(data.details.started_chapter_id)}</NarrativeHint>
        <NarrativeHint>已确认完成 · {titleFor(data.details.completed_chapter_id)}</NarrativeHint>
        {data.details.story_status !== 'completed' ? <NarrativeAction
          label={data.details.story_status === 'not_started' ? '确认开始' : '确认完成'}
          disabled={action.busy || !data.chapters.length}
          onPress={() => setConfirm(data.details.story_status === 'not_started' ? 'start' : 'complete')} /> : null}
        {data.details.story_status === 'completed' ? <NarrativeAction label="撤销完成" onPress={() => setConfirm('undo_complete')} /> : null}
        {data.details.story_status !== 'not_started' ? <NarrativeAction label="撤销开始" onPress={() => setConfirm('undo_start')} /> : null}
      </NarrativeSection>
      <NarrativeSection title="起因 / 经过 / 结果">{body}</NarrativeSection>
      <NarrativeSection title="关联章节 · 只读">
        {!data.chapters.length ? <NarrativeHint>请在章节编辑器中关联本事件。</NarrativeHint> : null}
        {data.chapters.map(c => <NarrativeRow key={c.chapter_id} title={c.chapter_title}>
          <NarrativeAction label="打开章节" onPress={() => onChapter(c.chapter_id)} />
        </NarrativeRow>)}
      </NarrativeSection>
      <NarrativeSection title="影响的叙事线">
        {!data.lines.length ? <NarrativeHint>尚未关联叙事线。</NarrativeHint> : null}
        {data.lines.map(l => <NarrativeRow key={l.id} title={l.line_title} detail={[l.state_before, l.state_after].filter(Boolean).join(' → ')}>
          <NarrativeAction label="查看" onPress={() => onOpen(l.line_id)} />
        </NarrativeRow>)}
      </NarrativeSection>
    </> : null}
    <NarrativePicker visible={confirm === 'start' || (confirm === 'complete' && !completionChapter)}
      title={confirm === 'start' ? '确认开始章节' : '确认完成章节'}
      rows={(data?.chapters ?? []).map(c => ({ id: c.chapter_id, title: c.chapter_title }))}
      onSelect={chapter => {
        if (confirm === 'complete') { setCompletionChapter(chapter); setConfirm(null); }
        else apply(chapter);
      }} onClose={() => setConfirm(null)} />
    <NarrativeForm visible={!!completionChapter} title="确认完成 · 核对各线结果"
      fields={(data?.lines ?? []).map(l => ({ key: l.id, label: l.line_title + ' · 变化后状态', value: l.state_after }))}
      onClose={() => setCompletionChapter(null)} onSave={async values => {
        if (!completionChapter) return;
        await confirmEventCompleted(await getDb(), id, completionChapter,
          (data?.lines ?? []).map(l => ({ beatId: l.id, stateAfter: values[l.id] ?? l.state_after })));
        resource.reload();
      }} />
    <ConfirmDialog visible={confirm === 'undo_start' || confirm === 'undo_complete'}
      title={confirm === 'undo_start' ? '撤销开始确认？' : '撤销完成确认？'}
      message="章节关联将保留。撤销开始也会撤销完成确认。"
      confirmLabel="撤销" onConfirm={() => apply()} onCancel={() => setConfirm(null)} />
  </ScrollView>;
}
