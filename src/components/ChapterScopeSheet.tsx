import { useCallback, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions } from 'react-native';
import { createReadScope } from '../ai/context/scope/readScope';
import { loadReadView, renderReadContext } from '../ai/context/scope/readView';
import { getDb } from '../db/db';
import { listChapterEventOptions } from '../db/repos/narrativeCatalog';
import { BottomSheet } from './BottomSheet';
import { NarrativeBoundaryPanel, type BoundarySelection } from './NarrativeBoundaryPanel';
import { NarrativeAction, NarrativeHint, NarrativeLoadState, NarrativeRow, useNarrativeLoad } from './NarrativeUI';

function ScopePreview({ bookId, chapterId, selection }: { bookId: string; chapterId: string; selection: BoundarySelection }) {
  const load = useCallback(async () => {
    const scope = createReadScope({ bookId, chapterId, mode: 'writing', ...selection });
    const view = await loadReadView(await getDb(), scope);
    return renderReadContext(view);
  }, [bookId, chapterId, selection]);
  const result = useNarrativeLoad(load);
  return <>
    <NarrativeLoadState loading={result.loading} error={result.error} retry={result.reload} />
    {result.data !== null ? <NarrativeHint>{result.data || '暂无章节资料。'}</NarrativeHint> : null}
  </>;
}

function ChapterPlanChoices({ bookId, chapterId, selection, onChange }: {
  bookId: string; chapterId: string; selection: BoundarySelection; onChange: (s: BoundarySelection) => void;
}) {
  const load = useCallback(async () => (await listChapterEventOptions(await getDb(), bookId, chapterId))
    .filter(e => e.linked), [bookId, chapterId]);
  const result = useNarrativeLoad(load);
  return <>
    <NarrativeRow title="计划参考 · 本章事件" />
    <NarrativeLoadState loading={result.loading} error={result.error} retry={result.reload} />
    {!result.loading && !result.error && !result.data?.length ? <NarrativeHint>本章尚未关联事件。</NarrativeHint> : null}
    {(result.data ?? []).map(event => {
      const included = event.chapter_count === 1
        ? !selection.excludedEventIds?.includes(event.id) : !!selection.planEventIds?.includes(event.id);
      const toggle = () => {
        const key = event.chapter_count === 1 ? 'excludedEventIds' : 'planEventIds';
        const ids = selection[key] ?? [];
        onChange({ ...selection, [key]: ids.includes(event.id) ? ids.filter(id => id !== event.id) : [...ids, event.id] });
      };
      return <NarrativeRow key={event.id} title={event.title} detail={event.chapter_count > 1 ? '跨章事件' : undefined}>
        <NarrativeAction label={included ? '已选 · 移除' : '加入计划'} onPress={toggle} />
      </NarrativeRow>;
    })}
  </>;
}

export function ChapterScopeSheet({ bookId, chapterId, selection, onChange, onClose, onAi }: {
  bookId: string; chapterId: string; selection: BoundarySelection; onChange: (s: BoundarySelection) => void;
  onClose: () => void; onAi: () => void;
}) {
  const { height } = useWindowDimensions();
  const [preview, setPreview] = useState(false);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const changeBoundary = useCallback((boundary: BoundarySelection) => {
    onChange({ ...selectionRef.current, targetLineId: boundary.targetLineId, completedEventIds: boundary.completedEventIds });
  }, [onChange]);
  return <BottomSheet visible onClose={onClose} handle keyboardAvoiding>
    <ScrollView style={{ maxHeight: height * 0.7 }} keyboardShouldPersistTaps="handled">
      <NarrativeRow title="本章资料 · 写作">
        <NarrativeAction label="关闭" onPress={onClose} />
      </NarrativeRow>
      <NarrativeHint>默认使用章开始前状态。本章章纲及允许的关联事件作为计划参考。</NarrativeHint>
      <NarrativeBoundaryPanel bookId={bookId} chapterId={chapterId} initial={selection} onScopeChange={changeBoundary} />
      <ChapterPlanChoices bookId={bookId} chapterId={chapterId} selection={selection} onChange={onChange} />
      <NarrativeAction label={preview ? '收起资料内容' : '查看章节资料内容'} onPress={() => setPreview(p => !p)} />
      {preview ? <ScopePreview bookId={bookId} chapterId={chapterId} selection={selection} /> : null}
      <NarrativeAction label="使用此范围进入 AI 写作" onPress={onAi} />
    </ScrollView>
  </BottomSheet>;
}
