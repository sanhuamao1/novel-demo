import React from 'react';
import { TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ItemEditScreen } from '../src/features/lore/ItemEditScreen';
import { PropertyRow } from '../src/components/PropertyRow';
import { NarrativeAction, NarrativePicker } from '../src/components/NarrativeUI';
import { NarrativeBoundaryPanel } from '../src/components/NarrativeBoundaryPanel';
import { ActionSheet } from '../src/components/ActionSheet';
import { Popover, type PopoverItem } from '../src/components/Popover';
import { MentionDrawer } from '../src/components/MentionDrawer';
import { readNarrativeState } from '../src/db/repos/narrativeProjection';
import { setNarrativeInitialState } from '../src/db/repos/narrativeDetails';
import { saveItem } from '../src/db/repos/items';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ addListener: jest.fn() }),
  useRoute: () => ({ params: { itemId: 'line', isNew: true } }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../src/db/db', () => ({ getDb: async () => ({ execute: async () => ({ rows: [] }) }) }));
jest.mock('../src/db/repos/narrativeDetails', () => ({
  getNarrativeDetails: async () => ({ initial_state: '' }),
  listNarrativeSubjects: async () => [],
  setNarrativeInitialState: jest.fn(),
}));
jest.mock('../src/db/repos/narrativeCatalog', () => ({
  listNarrativeCardOptions: async () => [
    { id: 'a', title: '林凡', key: 'character', category: '角色' },
    { id: 'b', title: '青云宗', key: 'org', category: '组织' },
    { id: 'c', title: '同名自定义分类', key: null, category: '人物' },
  ],
  listCompletedLineEvents: async () => [{ id: 'e1', title: '相遇' }, { id: 'e2', title: '结盟' }],
}));
jest.mock('../src/db/repos/chapters', () => ({
  listChapterSummaries: async () => [{ id: '1', title: '上篇' }, { id: '2', title: '下篇' }],
}));
jest.mock('../src/db/repos/narrativeProjection', () => ({
  readNarrativeState: jest.fn(async () => ({
    status: 'known', initialState: '陌生', effectiveState: '合作', changes: [],
  })),
}));
jest.mock('../src/db/repos/categories', () => ({
  getCategory: async () => ({ key: 'narrative_relation', placement: 'narrative', view: 'card' }),
}));
jest.mock('../src/db/repos/items', () => ({
  getItem: async () => ({
    id: 'line', category_id: 'relation', title: '未命名', content_md: '', aliases_json: '[]',
  }),
  saveItem: jest.fn(),
}));
jest.mock('../src/components/MentionDrawer', () => ({ MentionDrawer: () => null }));
jest.mock('../src/ai', () => jest.requireActual('../src/ai/useCases/cardGeneration/categoryPrompt'));

test('card actions are grouped and mention detection starts from the menu', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ItemEditScreen />); });
  const items: PopoverItem[] = tree.root.findByType(Popover).props.items;
  expect(items.map(item => item.label)).toEqual(['AI 生成', '识别引用', '插入模板']);
  await act(async () => { items[1].onPress(); });
  expect(tree.root.findByType(MentionDrawer).props.autoScan).toBe(true);
  await act(async () => { tree.unmount(); });
});

test('subject choices use the character category key even if its display name changed', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ItemEditScreen />); });
  const subjects = tree.root.findAllByType(PropertyRow).find(row => row.props.label === '主要对象');
  await act(async () => { subjects!.props.onPress(); });
  expect(tree.root.findByType(NarrativePicker).props.rows).toEqual([
    { id: 'a', title: '林凡', detail: '角色' },
  ]);
  await act(async () => { tree.unmount(); });
});

test('chapter progress includes earlier events and resets on chapter change', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<NarrativeBoundaryPanel bookId="book" lineId="line" initialState="陌生" />);
  });
  const rows = () => tree.root.findAllByType(PropertyRow);
  expect(rows().map(row => row.props.label)).toEqual(['参考章节', '章节进度', '初始状态', '当前状态']);
  expect(rows()[2].props.value).toBe('陌生');
  const select = async (id: string) => {
    await act(async () => { rows()[0].props.onPress(); });
    await act(async () => { tree.root.findByType(NarrativePicker).props.onSelect(id); });
  };
  await select('1');
  await act(async () => { rows()[1].props.onPress(); });
  await act(async () => { tree.root.findByType(ActionSheet).props.items[2].onPress(); });
  expect(readNarrativeState).toHaveBeenLastCalledWith(expect.anything(),
    expect.objectContaining({ chapterId: '1', completedEventIds: ['e1', 'e2'] }));
  expect(rows()[1].props.value).toBe('「结盟」后');
  await select('2');
  expect(rows()[1].props.value).toBe('章开始前');
  await act(async () => { tree.unmount(); });
});

test('initial state opens from a visible row and saves separately from planning', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ItemEditScreen />); });
  const rows = tree.root.findAllByType(PropertyRow);
  expect(rows.map(row => row.props.label)).toEqual(['别名', '主要对象', '初始状态']);
  await act(async () => { rows[2].props.onPress(); });
  const field = tree.root.findAllByType(TextInput).find(input => input.props.accessibilityLabel === '初始状态');
  expect(field?.props.multiline).toBe(true);
  await act(async () => { field!.props.onChangeText('两人素未谋面'); });
  const save = tree.root.findAllByType(NarrativeAction).find(button => button.props.label === '保存');
  await act(async () => { save!.props.onPress(); });
  expect(setNarrativeInitialState).toHaveBeenCalledWith(expect.anything(), 'line', '两人素未谋面');
  expect(saveItem).not.toHaveBeenCalled();
  await act(async () => { tree.unmount(); });
});

test('the alias sheet saves multiple names and removes duplicates', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ItemEditScreen />); });
  const alias = tree.root.findAllByType(PropertyRow).find(row => row.props.label === '别名');
  await act(async () => { alias!.props.onPress(); });
  const input = tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === '编辑别名');
  await act(async () => { input!.props.onChangeText('小凡\n 凡哥\n小凡'); });
  const save = tree.root.findAllByType(NarrativeAction).find(button => button.props.label === '保存');
  await act(async () => { save!.props.onPress(); });
  expect(saveItem).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ aliases: ['小凡', '凡哥'] }));
  expect(alias!.props.value).toBe('小凡、凡哥');
  await act(async () => { tree.unmount(); });
});
