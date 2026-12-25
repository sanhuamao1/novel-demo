import { useCallback, useEffect, useState } from 'react';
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
export function NarrativeBoundaryPanel({ bookId, lineId, chapterId, onScopeChange, initial }: {
  bookId: string; lineId?: string; chapterId?: string; onScopeChange?: (scope: BoundarySelection) => void;
  initial?: BoundarySelection;
}) {
  const [chosenChapter, setChosenChapter] = useState<string>();
  const [chosenLine, setChosenLine] = useState<string | undefined>(initial?.targetLineId);
  const [prefix, setPrefix] = useState<string[]>(initial?.completedEventIds ?? []);
  const [picker, setPicker] = useState<'chapter' | 'line' | null>(null);
  const chapter = chapterId ?? chosenChapter;
  const line = lineId ?? chosenLine;
  const load = useCallback(async () => {
    const db = await getDb();
    const [chapters, cards] = await Promise.all([listChapterSummaries(db, bookId), listNarrativeCardOptions(db, bookId)]);
    return { chapters, lines: cards.filter(c => c.placement === 'narrative') };
  }, [bookId]);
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
  return <NarrativeSection title="状态范围">
    <NarrativeLoadState loading={options.loading} error={options.error} retry={options.reload} />
    {!chapterId ? <NarrativeRow title={options.data?.chapters.find(c => c.id === chapter)?.title ?? '选择参考章节'}>
      <NarrativeAction label="选章节" onPress={() => setPicker('chapter')} />
    </NarrativeRow> : null}
    {!lineId ? <NarrativeRow title={options.data?.lines.find(c => c.id === line)?.title ?? '章开始前 · 选择叙事线查看状态'}>
      <NarrativeAction label="选叙事线" onPress={() => setPicker('line')} />
    </NarrativeRow> : null}
    {chapterId && !line ? <ChapterStartStates bookId={bookId} chapterId={chapterId}
      onSelect={id => { setChosenLine(id); setPrefix([]); }} /> : null}
    {chapter && line ? <>
      <NarrativeLoadState loading={projection.loading} error={projection.error} retry={projection.reload} />
      {!projection.loading && state ? state.status === 'known' ? <>
        <NarrativeHint>初态 · {state.initialState}</NarrativeHint>
        <NarrativeHint>当前 · {state.effectiveState}</NarrativeHint>
        {state.changes.map(c => <NarrativeHint key={c.eventId}>
          来源 · {projection.data?.beats.find(b => b.event_id === c.eventId)?.event_title ?? '事件已删除'}{c.impact ? ' · ' + c.impact : ''}
        </NarrativeHint>)}
      </> : <NarrativeHint>{state.reason}</NarrativeHint> : null}
      {!projection.loading && !projection.error ? <>
        <NarrativeHint>{prefix.length ? '章内已完成 · ' + prefix.length : '章开始前'}</NarrativeHint>
        {prefix.length < events.length ? <NarrativeAction label={'纳入完成事件 · ' + events[prefix.length].title}
          onPress={() => setPrefix(p => [...p, events[p.length].id])} /> : null}
        {prefix.length ? <NarrativeAction label="退回上一边界" onPress={() => setPrefix(p => p.slice(0, -1))} /> : null}
      </> : null}
    </> : null}
    <NarrativePicker visible={picker !== null} title={picker === 'chapter' ? '选择参考章节' : '选择叙事线'}
      rows={picker === 'chapter' ? (options.data?.chapters ?? []).map(c => ({ id: c.id, title: c.title }))
        : (options.data?.lines ?? []).map(c => ({ id: c.id, title: c.title, detail: c.category }))}
      onSelect={choose} onClose={() => setPicker(null)} error={options.error} busy={options.loading} />
  </NarrativeSection>;
}
