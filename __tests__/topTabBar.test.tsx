import React from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TopTabBar } from '../src/components/TopTabBar';
import { CategorySheet } from '../src/features/lore/CategorySheet';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native', () => {
  const native = Object.create(jest.requireActual('react-native'));
  Object.defineProperty(native, 'Pressable', { value: 'Pressable' });
  return native;
});

const tabs = [{ id: 'docs', name: '文档', icon: 'file' }, { id: 'people', name: '人物', icon: 'user' }];

test('top tabs have no long-press action and cancelling search returns to the selection', async () => {
  const onChange = jest.fn();
  const onQuery = jest.fn();
  const onExpand = jest.fn();
  const onAdd = jest.fn();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<TopTabBar tabs={tabs} activeId="people" onChange={onChange} onExpand={onExpand}
      query="" onQuery={onQuery} placeholder="搜索" onAdd={onAdd} addLabel="新建卡片" />);
  });
  const buttons = () => tree.root.findAllByType(Pressable);
  const labels = () => buttons().filter(b => b.props.accessibilityRole === 'tab');
  expect(labels().every(b => !b.props.onLongPress)).toBe(true);
  await act(async () => {
    labels()[0].props.onPress();
    for (const label of ['全部分类', '新建卡片', '搜索']) {
      buttons().find(b => b.props.accessibilityLabel === label)!.props.onPress();
    }
  });
  expect(onChange).toHaveBeenCalledWith('docs');
  expect(onExpand).toHaveBeenCalledTimes(1);
  expect(onAdd).toHaveBeenCalledTimes(1);
  await act(async () => {
    tree.root.findByType(TextInput).props.onChangeText('名字');
    buttons()[0].props.onPress();
  });
  expect(onQuery).toHaveBeenLastCalledWith('');
  expect(labels()[1].props.accessibilityState.selected).toBe(true);
  await act(async () => { tree.unmount(); });
});

test('category actions distinguish documents from editable categories', async () => {
  const props = { visible: true, tabs, onClose: jest.fn(), onSelect: jest.fn(), onAdd: jest.fn() };
  const onEdit = jest.fn();
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<CategorySheet {...props} activeId="docs" />); });
  const action = (label: string) => tree.root.findAllByType(Pressable)
    .find(button => button.props.accessibilityRole === 'button' &&
      button.findAllByType(Text).some(node => node.props.children === label));
  expect(action('编辑当前分类')).toBeUndefined();
  await act(async () => {
    action('＋ 添加分类')!.props.onPress();
    action('人物')!.props.onPress();
  });
  expect(props.onAdd).toHaveBeenCalledTimes(1);
  expect(props.onSelect).toHaveBeenCalledWith('people');
  await act(async () => { tree.update(<CategorySheet {...props} activeId="people" onEdit={onEdit} />); });
  await act(async () => { action('编辑当前分类')!.props.onPress(); });
  expect(onEdit).toHaveBeenCalledTimes(1);
  await act(async () => { tree.unmount(); });
});
