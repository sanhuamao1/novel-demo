import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { ActionSheet } from './ActionSheet';
import { PropertyGroup, PropertyRow } from './PropertyRow';
import { getDb } from '../db/db';
import { listChapterSummaries } from '../db/repos/chapters';
import { listChapterNarrativeLines, listCompletedLineEvents, listNarrativeCardOptions } from '../db/repos/narrativeCatalog';
import { listNarrativeBeats } from '../db/repos/narrativeBeats';
import { readNarrativeState } from '../db/repos/narrativeProjection';
import type { NarrativeProjection } from '../domain/narrative/projectNarrativeState';
import { NarrativeAction, NarrativeHint, NarrativeLoadState, NarrativePicker, NarrativeRow, NarrativeSection, useNarrativeLoad } from './NarrativeUI';

export type BoundarySelection = {
  targetLineId?: string; completedEventIds?: string[]; planEventIds?: string[]; excludedEventIds?: string[];
};

function ChapterStartStates({ bookId, chapterId, onSelect }: {
  bookId: string; chapterId: string; onSelect: (id: string) => void;
}) {
  const load = useCallback(async () => {
    const db = await getDb();
    const lines = await listChapterNarrativeLines(db, bookId, chapterId);
    return Promise.all(lines.map(async line => ({
      ...line, state: await readNarrativeState(db, { bookId, chapterId, lineId: line.id }),
    })));
  }, [bookId, chapterId]);
  const result = useNarrativeLoad(load);
  return <>
    <NarrativeHint>本章关联线的章开始前状态。选择一条线后将其加入 AI 资料。</NarrativeHint>
    <NarrativeLoadState loading={result.loading} error={result.error} retry={result.reload} />
    {(result.data ?? []).map(line => <NarrativeRow key={line.id} title={line.title}
      detail={line.state.status === 'known' ? '章开始前 · ' + line.state.effectiveState : line.state.reason}>
      <NarrativeAction label="选择此线" onPress={() => onSelect(line.id)} />
    </NarrativeRow>)}
    {!result.loading && !result.error && !result.data?.length ? <NarrativeHint>本章关联事件暂无叙事线。</NarrativeHint> : null}
  </>;
}

/** Select a chapter for a line, or a line for a chapter. In-chapter changes form a prefix. */
export function NarrativeBoundaryPanel({ bookId, lineId, chapterId, onScopeChange, initial, initialState }: {
  bookId: string; lineId?: string; chapterId?: string; onScopeChange?: (scope: BoundarySelection) => void;
  initial?: BoundarySelection; initialState?: string;
}) {
  const [chosenChapter, setChosenChapter] = useState<string>();
  const [chosenLine, setChosenLine] = useState<string | undefined>(initial?.targetLineId);
  const [prefix, setPrefix] = useState<string[]>(initial?.completedEventIds ?? []);
  const [picker, setPicker] = useState<'chapter' | 'line' | null>(null);
  const [progressOpen, setProgressOpen] = useState(false);
  const chapter = chapterId ?? chosenChapter;
  const line = lineId ?? chosenLine;
  const load = useCallback(async () => {
    const db = await getDb();
    const [chapters, cards] = await Promise.all([
      listChapterSummaries(db, bookId), lineId ? [] : listNarrativeCardOptions(db, bookId),
    ]);
    return { chapters, lines: cards.filter(c => c.placement === 'narrative') };
  }, [bookId, lineId]);
  const options = useNarrativeLoad(load);
  const loadState = useCallback(async () => {
    if (!chapter || !line) return null;
    const db = await getDb();
    const [state, events, beats] = await Promise.all([
      readNarrativeState(db, { bookId, chapterId: chapter, lineId: line, completedEventIds: prefix }),
      listCompletedLineEvents(db, bookId, line, chapter),
      listNarrativeBeats(db, line),
    ]);
    return { state, events, beats };
  }, [bookId, chapter, line, prefix]);
  const projection = useNarrativeLoad(loadState);
  useEffect(() => {
    onScopeChange?.({ targetLineId: line, completedEventIds: prefix });
  }, [line, prefix, onScopeChange]);
  const choose = (id: string) => {
    if (picker === 'chapter') setChosenChapter(id);
    else setChosenLine(id);
    setPrefix([]);
    setPicker(null);
  };
  const state: NarrativeProjection | undefined = projection.data?.state;
  const events = projection.data?.events ?? [];
  const chapterTitle = options.data?.chapters.find(c => c.id === chapter)?.title;
  const lastEvent = events[prefix.length - 1];
  const progress = lastEvent ? '「' + lastEvent.title + '」后' : '章开始前';
  const start = state?.status === 'known' ? state.initialState : initialState;
  const current = state?.status === 'known' ? state.effectiveState : undefined;
  const showCurrent = () => {
    if (state?.status !== 'known') return;
    const sources = state.changes.map(change =>
      projection.data?.beats.find(beat => beat.event_id === change.eventId)?.event_title ?? '事件已删除',
    );
    const detail = sources.length ? '最近的变化来源\n' + sources.join('\n') : '沿用初始状态';
    Alert.alert('当前状态', state.effectiveState + '\n\n' + detail);
  };
  return <NarrativeSection title={lineId ? '章节状态' : '状态范围'}>
    <NarrativeLoadState loading={options.loading} error={options.error} retry={options.reload} />
    {lineId ? <>
      <PropertyGroup>
        <PropertyRow label="参考章节" value={chapterTitle} placeholder="选择章节" onPress={() => setPicker('chapter')} />
        <PropertyRow label="章节进度" placeholder={chapter ? '读取中…' : '先选择章节'}
          value={chapter && !projection.loading ? progress : undefined}
          onPress={events.length ? () => setProgressOpen(true) : undefined} />
        <PropertyRow label="初始状态" value={start} multiline placeholder="尚未填写"
          onPress={start ? () => Alert.alert('初始状态', start) : undefined} />
        <PropertyRow label="当前状态" value={current} multiline onPress={current ? showCurrent : undefined}
          placeholder={chapter ? (projection.loading ? '读取中…' : '暂时无法确定') : '先选择章节'} />
      </PropertyGroup>
      <ActionSheet visible={progressOpen} onClose={() => setProgressOpen(false)} items={[
        { label: '章开始前', onPress: () => setPrefix([]) },
        ...events.map((event, index) => ({
          label: '「' + event.title + '」后',
          onPress: () => setPrefix(events.slice(0, index + 1).map(item => item.id)),
        })),
      ]} />
    </> : null}
    {!lineId && !chapterId ? <NarrativeRow title={chapterTitle ?? '选择参考章节'}>
      <NarrativeAction label="选章节" onPress={() => setPicker('chapter')} />
    </NarrativeRow> : null}
    {!lineId ? <NarrativeRow title={options.data?.lines.find(c => c.id === line)?.title ?? '章开始前 · 选择叙事线查看状态'}>
      <NarrativeAction label="选叙事线" onPress={() => setPicker('line')} />
    </NarrativeRow> : null}
    {chapterId && !line ? <ChapterStartStates bookId={bookId} chapterId={chapterId}
      onSelect={id => { setChosenLine(id); setPrefix([]); }} /> : null}
    {chapter && line ? <>
      <NarrativeLoadState loading={projection.loading} error={projection.error} retry={projection.reload} />
      {state && state.status !== 'known' ? <NarrativeHint>{state.reason}</NarrativeHint> : null}
      {!lineId && state?.status === 'known' ? <>
        <NarrativeHint>初态 · {state.initialState}</NarrativeHint>
        <NarrativeHint>当前 · {state.effectiveState}</NarrativeHint>
        {state.changes.map(c => <NarrativeHint key={c.eventId}>
          来源 · {projection.data?.beats.find(b => b.event_id === c.eventId)?.event_title ?? '事件已删除'}
        </NarrativeHint>)}
      </> : null}
      {!lineId && !projection.loading && !projection.error ? <>
        <NarrativeHint>{prefix.length ? '章内已完成 · ' + prefix.length : '章开始前'}</NarrativeHint>
        {prefix.length < events.length ? <NarrativeAction label={'纳入完成事件 · ' + events[prefix.length].title}
          onPress={() => setPrefix(p => [...p, events[p.length].id])} /> : null}
        {prefix.length ? <NarrativeAction label="退回上一边界" onPress={() => setPrefix(p => p.slice(0, -1))} /> : null}
      </> : null}
    </> : null}
    <NarrativePicker visible={picker !== null} title={picker === 'chapter' ? '选择参考章节' : '选择叙事线'}
      emptyText={picker === 'chapter' ? '请先新建章节。' : '请先新建叙事线。'}
      rows={picker === 'chapter' ? (options.data?.chapters ?? []).map(c => ({ id: c.id, title: c.title }))
        : (options.data?.lines ?? []).map(c => ({ id: c.id, title: c.title, detail: c.category }))}
      onSelect={choose} onClose={() => setPicker(null)} error={options.error} busy={options.loading} />
  </NarrativeSection>;
}
