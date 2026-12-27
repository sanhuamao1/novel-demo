import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { RelationButton } from '../src/components/RelationButton';
import { RelationEditor } from '../src/components/RelationEditor';
import { listRelationsByItem } from '../src/db/repos/relations';
import type { LoreItemRow } from '../src/db/types';

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path' }));
jest.mock('../src/db/db', () => ({ getDb: async () => ({}) }));
jest.mock('../src/db/repos/relations', () => ({ listRelationsByItem: jest.fn() }));
jest.mock('../src/components/Toast', () => ({ useToast: () => null }));
jest.mock('../src/components/BottomSheet', () => ({ BottomSheet: 'BottomSheet' }));
jest.mock('../src/components/RelationEditor', () => ({ RelationEditor: 'RelationEditor' }));
jest.mock('react-native', () => {
  const native = Object.create(jest.requireActual('react-native'));
  Object.defineProperty(native, 'Pressable', { value: 'Pressable' });
  return native;
});

test('adding a relation updates the badge and opens the other endpoint for incoming links', async () => {
  const open = jest.fn();
  const item = { id: 'b', title: '乙', book_id: 'book' } as LoreItemRow;
  (listRelationsByItem as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce([{
    id: 'link', position: 'target', direction: 'directed', source_item_id: 'a',
    target_item_id: 'b', source_title: '甲', target_title: '乙', source_category_name: '人物',
  }]);
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<RelationButton item={item} onOpenItem={open} />); });
  const labels = () => tree.root.findAllByType(Text).map(t => t.props.children);
  const press = async (index: number) => {
    await act(async () => { tree.root.findAllByType(Pressable)[index].props.onPress(); });
  };
  expect(labels()).toEqual([]);
  await press(0);
  expect(labels()).toContain('暂无关联');
  await press(1);
  const editor = tree.root.findByType(RelationEditor);
  expect(editor.props.relation).toBeNull();
  await act(async () => {
    editor.props.onSaved();
    editor.props.onClose();
  });
  expect(labels()).toContain('甲 → 乙');
  await press(2);
  expect(open).toHaveBeenCalledWith('a');
  expect(labels()).toEqual([1]);
  await act(async () => { tree.unmount(); });
});
