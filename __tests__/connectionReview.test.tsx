import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { KeyboardAvoidingView, ScrollView, TextInput } from 'react-native';
import { ConnectionReviewScreen } from '../src/features/ai/ConnectionReviewScreen';
import { NarrativeAction } from '../src/components/NarrativeUI';
import { loadConnectionReview, saveConnectionReview } from '../src/db/repos/connectionReviews';

jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ params: { messageId: 'm', bookId: 'b' } }),
  useNavigation: () => ({ goBack: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('react-native', () => {
  const native = Object.create(jest.requireActual('react-native'));
  Object.defineProperty(native, 'useWindowDimensions', {
    value: () => ({ width: 320, height: 568, scale: 1, fontScale: 1 }),
  });
  return native;
});
jest.mock('../src/db/db', () => ({ getDb: async () => ({}) }));
jest.mock('../src/db/repos/connectionReviews', () => ({
  loadConnectionReview: jest.fn(), saveConnectionReview: jest.fn(),
}));
jest.mock('../src/components/MarkdownView', () => ({ MarkdownBlock: () => null }));

const suggestion = { key: 's', line: { kind: 'card', id: 'l' }, event: { kind: 'draft', key: 'd' },
  changeType: '', changeDescription: '', stateBefore: '陌生', stateAfter: '合作', impact: '' };
const data = { meta: { plan: { suggestions: [suggestion] }, items: [{ draftKey: 'd', title: '相遇', contentMd: '经过' }] },
  state: { revision: 0, order: ['s'], rejected: [], edits: {} }, saved: [], titles: { l: '关系线' } };

test('review handles load errors, editing and confirmation', async () => {
  (loadConnectionReview as jest.Mock).mockRejectedValueOnce(new Error('读取失败')).mockResolvedValue(data);
  (saveConnectionReview as jest.Mock).mockResolvedValue(undefined);
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ConnectionReviewScreen />); });
  expect(tree.root.findByType(KeyboardAvoidingView)).toBeTruthy();
  expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
  const action = (label: string) => tree.root.findAllByType(NarrativeAction).find(n => n.props.label === label)!;
  await act(async () => { await action('重新加载').props.onPress(); });
  await act(async () => { action('查看与编辑').props.onPress(); });
  await act(async () => { tree.root.findAllByType(TextInput).find(n => n.props.accessibilityLabel === '变化后')!.props.onChangeText('信任'); });
  await act(async () => { action('采纳并关联').props.onPress(); });
  expect(saveConnectionReview).toHaveBeenCalledWith({}, expect.objectContaining({
    confirmKey: 's', state: expect.objectContaining({ edits: expect.objectContaining({
      s: expect.objectContaining({ stateAfter: '信任' }),
    }) }),
  }));
  await act(async () => { tree.unmount(); });
});

test('review shows an empty state and supports rejecting a suggestion', async () => {
  (loadConnectionReview as jest.Mock).mockResolvedValueOnce({
    ...data, meta: { plan: { suggestions: [] }, items: [] },
    state: { revision: 0, order: [], rejected: [], edits: {} },
  }).mockResolvedValue(data);
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ConnectionReviewScreen />); });
  expect(JSON.stringify(tree.toJSON())).toContain('暂无关联建议');
  await act(async () => { tree.unmount(); });
  await act(async () => { tree = create(<ConnectionReviewScreen />); });
  await act(async () => {
    tree.root.findAllByType(NarrativeAction).find(n => n.props.label === '拒绝')!.props.onPress();
  });
  expect(saveConnectionReview).toHaveBeenCalledWith({}, expect.objectContaining({
    state: expect.objectContaining({ rejected: ['s'] }),
  }));
  await act(async () => { tree.unmount(); });
});
