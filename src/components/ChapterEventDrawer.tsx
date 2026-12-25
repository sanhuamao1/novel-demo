import { useCallback, useState } from 'react';
import { getDb } from '../db/db';
import { addEventChapter, removeEventChapter } from '../db/repos/eventChapters';
import { listChapterEventOptions } from '../db/repos/narrativeCatalog';
import { ConfirmDialog } from './ConfirmDialog';
import { NarrativePicker, STORY_LABEL, useNarrativeLoad, useNarrativeMutation } from './NarrativeUI';

/** Mount while open so each opening reads the latest chapter links. */
export function ChapterEventDrawer({ bookId, chapterId, onClose, onNew, onOpen }: {
  bookId: string; chapterId: string; onClose: () => void; onNew: () => void; onOpen: (id: string) => void;
}) {
  const load = useCallback(async () => listChapterEventOptions(await getDb(), bookId, chapterId), [bookId, chapterId]);
  const { data, error, loading, reload } = useNarrativeLoad(load);
  const mutation = useNarrativeMutation(reload);
  const [removing, setRemoving] = useState<string | null>(null);
  const rows = (data ?? []).map(row => ({ id: row.id, title: row.title, detail: STORY_LABEL[row.status] }));
  const toggle = (eventId: string) => {
    const row = data?.find(r => r.id === eventId);
    if (!row) return;
    if (row.linked) { setRemoving(eventId); return; }
    mutation.mutate(async () => addEventChapter(await getDb(), { eventId, chapterId }));
  };
  return <>
    <NarrativePicker visible title="本章关联事件" rows={rows}
      selected={(data ?? []).filter(r => r.linked).map(r => r.id)}
      busy={loading || mutation.busy} error={error ?? mutation.error} onRetry={error ? reload : undefined}
      onSelect={toggle} onClose={onClose} onNew={onNew} onOpen={onOpen} />
    <ConfirmDialog visible={removing !== null} title="解除本章关联？"
      message="若该章是事件的确认位置，解除关联会撤销对应确认。"
      confirmLabel="解除关联" destructive
      onCancel={() => setRemoving(null)} onConfirm={() => {
        const eventId = removing;
        setRemoving(null);
        if (eventId) mutation.mutate(async () => removeEventChapter(await getDb(), { eventId, chapterId }));
      }} />
  </>;
}
