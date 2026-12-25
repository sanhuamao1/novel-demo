import type { NarrativeBeatView } from '../db/types';
import { NarrativeAction, NarrativeHint, NarrativeRow, NarrativeSection, STORY_LABEL } from './NarrativeUI';

/** Line-local order is independent of chapter position and event confirmation. */
export function NarrativeTimeline({ beats, busy, onOpen, onEdit, onMove, onRemove, onAdd }: {
  beats: NarrativeBeatView[]; busy: boolean;
  onOpen: (id: string) => void; onEdit: (beat: NarrativeBeatView) => void;
  onMove: (index: number, delta: number) => void; onRemove: (id: string) => void; onAdd: () => void;
}) {
  return <NarrativeSection title="关联事件 · 线内顺序">
    {!beats.length ? <NarrativeHint>尚未关联事件。选择已有事件后填写变化。</NarrativeHint> : null}
    {beats.map((beat, index) => <NarrativeRow key={beat.id}
      title={String(index + 1).padStart(2, '0') + ' · ' + beat.event_title}
      detail={(beat.story_status ? STORY_LABEL[beat.story_status] + ' · ' : '') +
        ([beat.state_before, beat.state_after].filter(Boolean).join(' → ') || '尚未填写变化')}>
      <NarrativeAction label="查看" onPress={() => onOpen(beat.event_id)} />
      <NarrativeAction label="编辑" onPress={() => onEdit(beat)} />
      <NarrativeAction label="上移" disabled={busy || index === 0} onPress={() => onMove(index, -1)} />
      <NarrativeAction label="下移" disabled={busy || index === beats.length - 1} onPress={() => onMove(index, 1)} />
      <NarrativeAction label="解除" disabled={busy} onPress={() => onRemove(beat.id)} />
    </NarrativeRow>)}
    <NarrativeAction label="＋ 关联已有事件" onPress={onAdd} />
  </NarrativeSection>;
}
