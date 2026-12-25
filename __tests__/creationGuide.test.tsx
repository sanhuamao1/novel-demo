import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ScrollView } from 'react-native';
import { CreationGuide } from '../src/features/creation/CreationGuide';
import { STAGES } from '../src/ai/prompts/stages';

test('guide permits skipping and revisiting unfinished stages and opening chapters', async () => {
  const select = jest.fn();
  const chapters = jest.fn();
  const stages = STAGES.map(stage => ({ ...stage, done: false }));
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<CreationGuide stages={stages} index={1}
    onSelect={select} onChapters={chapters} />); });
  const buttons = () => tree.root.findAll(node => typeof node.props.onPress === 'function');
  const byText = (text: string) => buttons().find(button => button.props.accessibilityLabel === text)!;
  await act(async () => { byText('下一环节 / 跳过').props.onPress(); });
  expect(select).toHaveBeenCalledWith(2);
  await act(async () => { byText('创作导向').props.onPress(); });
  expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
  await act(async () => { byText('总纲').props.onPress(); });
  expect(select).toHaveBeenCalledWith(STAGES.findIndex(s => s.key === 'overall'));
  const chapterIndex = STAGES.findIndex(s => s.key === 'chapter');
  await act(async () => { tree.update(<CreationGuide stages={stages} index={chapterIndex}
    onSelect={select} onChapters={chapters} />); });
  await act(async () => { byText('打开章节列表').props.onPress(); });
  expect(chapters).toHaveBeenCalledTimes(1);
  await act(async () => { byText('返回上一环节').props.onPress(); });
  expect(select).toHaveBeenCalledWith(chapterIndex - 1);
  await act(async () => { tree.unmount(); });
});

test('guide renders safely without an available stage', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<CreationGuide stages={[]} index={0}
    onSelect={() => {}} onChapters={() => {}} />); });
  expect(tree.toJSON()).toBeNull();
  await act(async () => { tree.unmount(); });
});
