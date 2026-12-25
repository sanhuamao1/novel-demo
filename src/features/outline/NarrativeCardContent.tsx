import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { getDb } from '../../db/db';
import { confirmEventCompleted, confirmEventStarted, getEventDetails, undoEventCompleted, undoEventStarted } from '../../db/repos/eventDetails';
import { listEventChapters } from '../../db/repos/eventChapters';
import { addNarrativeSubject, getNarrativeDetails, listNarrativeSubjects, removeNarrativeSubject, setNarrativeInitialState, updateNarrativeSubjectRole } from '../../db/repos/narrativeDetails';
import { createNarrativeBeat, deleteNarrativeBeat, listNarrativeBeats, listNarrativeBeatsByEvent, reorderNarrativeBeats, updateNarrativeBeat } from '../../db/repos/narrativeBeats';
import { listNarrativeCardOptions } from '../../db/repos/narrativeCatalog';
import type { NarrativeBeatView } from '../../db/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { NarrativeBoundaryPanel } from '../../components/NarrativeBoundaryPanel';
import { NarrativeTimeline } from '../../components/NarrativeTimeline';
import { NarrativeAction, NarrativeForm, NarrativeHint, NarrativeLoadState, NarrativePicker, NarrativeRow, NarrativeSection, narrativeStyles, STORY_LABEL, useNarrativeLoad, useNarrativeMutation } from '../../components/NarrativeUI';

const beatFields = [
  ['changeType', '变化类型'], ['changeDescription', '变化说明'], ['stateBefore', '变化前状态'],
  ['stateAfter', '变化后状态'], ['impact', '影响'],
] as const;
type FormTarget = { kind: 'initial' } | { kind: 'role'; itemId: string; role: string } |
  { kind: 'beat'; eventId: string; beat?: NarrativeBeatView };

export function NarrativeLineContent({ id, bookId, categoryName, planning, onOpen }: {
  id: string; bookId: string; categoryName: string; planning: ReactNode; onOpen: (id: string) => void;
}) {
  const load = useCallback(async () => {
    const db = await getDb();
    const [details, subjects, beats, cards] = await Promise.all([
      getNarrativeDetails(db, id), listNarrativeSubjects(db, id), listNarrativeBeats(db, id),
      listNarrativeCardOptions(db, bookId),
    ]);
    if (!details) throw new Error('叙事初态记录不存在。');
    return { details, subjects, beats, cards };
  }, [id, bookId]);
  const resource = useNarrativeLoad(load);
  const action = useNarrativeMutation(resource.reload);
  const [picker, setPicker] = useState<'subject' | 'event' | null>(null);
  const [form, setForm] = useState<FormTarget | null>(null);
  const [remove, setRemove] = useState<{ kind: 'subject' | 'beat'; id: string } | null>(null);
  const data = resource.data;
  const choose = (target: string) => {
    if (picker === 'subject') {
      action.mutate(async () => { await addNarrativeSubject(await getDb(), { lineId: id, itemId: target }); setPicker(null); });
    } else {
      setPicker(null);
      setForm({ kind: 'beat', eventId: target });
    }
  };
  const move = (index: number, delta: number) => {
    const ids = data?.beats.map(b => b.id) ?? [];
    if (index + delta < 0 || index + delta >= ids.length) return;
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    action.mutate(async () => reorderNarrativeBeats(await getDb(), id, ids));
  };
  const beatValues = (beat?: NarrativeBeatView) => ({
    changeType: beat?.change_type ?? '', changeDescription: beat?.change_description ?? '',
    stateBefore: beat?.state_before ?? data?.beats.at(-1)?.state_after ?? data?.details.initial_state ?? '',
    stateAfter: beat?.state_after ?? '', impact: beat?.impact ?? '',
  });
  const values = form?.kind === 'beat' ? beatValues(form.beat) : null;
  const fields = form?.kind === 'initial' ? [{ key: 'initial', label: '初态', value: data?.details.initial_state ?? '' }]
    : form?.kind === 'role' ? [{ key: 'role', label: '追踪角色', value: form.role }]
    : values ? beatFields.map(([key, label]) => ({ key, label, value: values[key] })) : [];
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={narrativeStyles.content}>
    <NarrativeSection title={categoryName + ' · 规划方向'}>{planning}</NarrativeSection>
    <NarrativeLoadState loading={resource.loading} error={resource.error} retry={resource.reload} />
    {action.error ? <NarrativeHint>{action.error}</NarrativeHint> : null}
    {data ? <>
      <NarrativeSection title="初态">
        <NarrativeHint>{data.details.initial_state || '尚未填写初态。'}</NarrativeHint>
        <NarrativeAction label="编辑初态" onPress={() => setForm({ kind: 'initial' })} />
      </NarrativeSection>
      <NarrativeSection title="追踪对象">
        {!data.subjects.length ? <NarrativeHint>尚未关联追踪对象。</NarrativeHint> : null}
        {data.subjects.map(s => <NarrativeRow key={s.item_id} title={s.item_title} detail={s.category_name + (s.role ? ' · ' + s.role : '')}>
          <NarrativeAction label="查看" onPress={() => onOpen(s.item_id)} />
          <NarrativeAction label="角色" onPress={() => setForm({ kind: 'role', itemId: s.item_id, role: s.role })} />
          <NarrativeAction label="移除" disabled={action.busy} onPress={() => setRemove({ kind: 'subject', id: s.item_id })} />
        </NarrativeRow>)}
        <NarrativeAction label="＋ 追踪对象" onPress={() => setPicker('subject')} />
      </NarrativeSection>
      <NarrativeBoundaryPanel bookId={bookId} lineId={id} />
      <NarrativeTimeline beats={data.beats} busy={action.busy} onOpen={onOpen} onMove={move}
        onEdit={b => setForm({ kind: 'beat', eventId: b.event_id, beat: b })}
        onRemove={beatId => setRemove({ kind: 'beat', id: beatId })} onAdd={() => setPicker('event')} />
      <NarrativePicker visible={picker !== null} title={picker === 'subject' ? '选择追踪对象' : '选择事件'}
        rows={data.cards.filter(c => picker === 'event' ? c.key === 'event' : c.id !== id)
          .filter(c => picker === 'event' ? !data.beats.some(b => b.event_id === c.id) : !data.subjects.some(s => s.item_id === c.id))
          .map(c => ({ id: c.id, title: c.title, detail: c.category }))}
        busy={action.busy} error={action.error} onSelect={choose} onClose={() => setPicker(null)} />
    </> : null}
    <NarrativeForm visible={!!form} title={form?.kind === 'initial' ? '编辑初态' : form?.kind === 'role' ? '追踪角色' : '编辑事件变化'}
      fields={fields} onClose={() => setForm(null)} onSave={async v => {
        if (!form) return;
        const db = await getDb();
        if (form.kind === 'initial') await setNarrativeInitialState(db, id, v.initial);
        else if (form.kind === 'role') await updateNarrativeSubjectRole(db, id, form.itemId, v.role);
        else if (form.beat) await updateNarrativeBeat(db, form.beat.id, v);
        else await createNarrativeBeat(db, { lineId: id, eventId: form.eventId, ...v });
        resource.reload();
      }} />
    <ConfirmDialog visible={!!remove} title="解除关联？" message="仅移除关联，卡片会保留。" confirmLabel="解除" destructive
      onCancel={() => setRemove(null)} onConfirm={() => {
        const target = remove; setRemove(null);
        if (target) action.mutate(async () => {
          const db = await getDb();
          if (target.kind === 'subject') await removeNarrativeSubject(db, id, target.id);
          else await deleteNarrativeBeat(db, target.id);
        });
      }} />
  </ScrollView>;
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
