import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ChapterEventDrawer } from '../src/components/ChapterEventDrawer';
import { EventCardContent } from '../src/features/outline/NarrativeCardContent';
import { NarrativeAction, NarrativeForm, NarrativePicker } from '../src/components/NarrativeUI';
import { addEventChapter, removeEventChapter } from '../src/db/repos/eventChapters';
import { confirmEventCompleted, confirmEventStarted, getEventDetails } from '../src/db/repos/eventDetails';
import { listChapterEventOptions } from '../src/db/repos/narrativeCatalog';
import { listNarrativeBeatsByEvent } from '../src/db/repos/narrativeBeats';

jest.mock('../src/db/db', () => ({ getDb: jest.fn(async () => ({})) }));
jest.mock('../src/db/repos/eventChapters', () => ({
  addEventChapter: jest.fn(async () => {}), removeEventChapter: jest.fn(async () => {}),
  listEventChapters: jest.fn(async () => [{ chapter_id: 'c', chapter_title: '第一章', event_id: 'e' }]),
}));
jest.mock('../src/db/repos/eventDetails', () => ({
  getEventDetails: jest.fn(async () => ({ story_status: 'not_started', started_chapter_id: null, completed_chapter_id: null })),
  confirmEventStarted: jest.fn(async () => {}), confirmEventCompleted: jest.fn(async () => {}),
  undoEventStarted: jest.fn(), undoEventCompleted: jest.fn(),
}));
jest.mock('../src/db/repos/narrativeCatalog', () => ({
  listChapterEventOptions: jest.fn(async () => [{ id: 'e', title: '事件', status: 'not_started', linked: 0 }]),
}));
jest.mock('../src/db/repos/narrativeBeats', () => ({
  listNarrativeBeatsByEvent: jest.fn(async () => [{ id: 'b', line_title: '关系线', state_after: '计划' }]),
}));
jest.mock('../src/components/ConfirmDialog', () => ({ ConfirmDialog: () => null }));
jest.mock('../src/components/NarrativeUI', () => {
  const actual = jest.requireActual('../src/components/NarrativeUI');
  return {
    ...actual,
    NarrativeSection: ({ children }: { children: React.ReactNode }) => children,
    NarrativeRow: ({ children }: { children: React.ReactNode }) => children,
    NarrativeHint: () => null, NarrativeLoadState: () => null,
    NarrativeAction: () => null, NarrativePicker: () => null, NarrativeForm: () => null,
  };
});

beforeEach(() => jest.clearAllMocks());

test('chapter association never confirms story progress', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ChapterEventDrawer bookId="book" chapterId="c" onClose={() => {}} onNew={() => {}} onOpen={() => {}} />); });
  await act(async () => { tree.root.findByType(NarrativePicker).props.onSelect('e'); });
  expect(listChapterEventOptions).toHaveBeenCalled();
  expect(addEventChapter).toHaveBeenCalledWith({}, { eventId: 'e', chapterId: 'c' });
  expect(removeEventChapter).not.toHaveBeenCalled();
  expect(confirmEventStarted).not.toHaveBeenCalled();
  expect(confirmEventCompleted).not.toHaveBeenCalled();
  await act(async () => { tree.unmount(); });
});

test('progress confirmation uses its own controls and never adds a chapter link', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<EventCardContent id="e" body={null} onOpen={() => {}} onChapter={() => {}} />); });
  const start = tree.root.findAllByType(NarrativeAction).find(n => n.props.label === '确认开始');
  await act(async () => { start!.props.onPress(); });
  await act(async () => { tree.root.findByType(NarrativePicker).props.onSelect('c'); });
  expect(confirmEventStarted).toHaveBeenCalledWith({}, 'e', 'c');
  expect(addEventChapter).not.toHaveBeenCalled();
  (getEventDetails as jest.Mock).mockResolvedValueOnce({ story_status: 'in_progress', started_chapter_id: 'c', completed_chapter_id: null });
  await act(async () => { tree.root.findByType(NarrativePicker).props.onClose(); tree.unmount(); });
  (getEventDetails as jest.Mock).mockResolvedValue({ story_status: 'in_progress', started_chapter_id: 'c', completed_chapter_id: null });
  await act(async () => { tree = create(<EventCardContent id="e" body={null} onOpen={() => {}} onChapter={() => {}} />); });
  await act(async () => { tree.root.findAllByType(NarrativeAction).find(n => n.props.label === '确认完成')!.props.onPress(); });
  await act(async () => { tree.root.findByType(NarrativePicker).props.onSelect('c'); });
  expect(confirmEventCompleted).not.toHaveBeenCalled();
  expect(listNarrativeBeatsByEvent).toHaveBeenCalled();
  await act(async () => { await tree.root.findByType(NarrativeForm).props.onSave({ b: '实际' }); });
  expect(confirmEventCompleted).toHaveBeenCalledWith({}, 'e', 'c', [{ beatId: 'b', stateAfter: '实际' }]);
  expect(addEventChapter).not.toHaveBeenCalled();
  await act(async () => { tree.unmount(); });
});
