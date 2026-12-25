import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { StageDef, StageKey } from '../../ai/prompts/stages';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

const guidance: Record<StageKey, string> = {
  idea: '从灵感开始，先确定作品前提。',
  work: '确定作品定位，按需采纳少量叙事线种子。',
  character: '完善人物的稳定设定，成长与关系变化交给叙事线。',
  world: '按故事需要补充世界观、地点和组织。',
  overall: '规划全书结构和关键转折。可随时返回叙事线修订。',
  narrative: '为对象或关系设计变化方向，可与总纲往返调整。',
  event: '指定篇或阶段，优先复用事件，再逐项确认叙事节点。',
  volume: '按需规划本篇目标、转折与衔接。',
  chapter: '进入章节列表创建章节，在编辑器中规划和写作。',
};

export function CreationGuide({ stages, index, onSelect, onChapters }: {
  stages: (StageDef & { done: boolean })[];
  index: number;
  onSelect: (index: number) => void;
  onChapters: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
      setExpanded(false);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const stage = stages[index];
  if (!stage) return null;
  const next = stages.findIndex((s, i) => i > index && s.enabled);
  const prev = stages.reduce((found, s, i) => i < index && s.enabled ? i : found, -1);
  return (
    <View style={styles.container}>
      <Pressable accessibilityRole="button" accessibilityLabel="创作导向" accessibilityState={{ expanded }}
        onPress={() => setExpanded(value => !value)} style={styles.heading}>
        <Text style={styles.title}>创作导向 · {stage.label}</Text>
        <Text style={styles.link}>{expanded ? '收起' : '环节'}</Text>
      </Pressable>
      {!keyboardVisible ? <Text style={styles.hint}>{guidance[stage.key]}</Text> : null}
      {expanded ? (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {stages.map((s, i) => s.enabled ? (
            <Pressable key={s.key} accessibilityRole="button" accessibilityLabel={s.label}
              accessibilityState={{ selected: index === i }}
              onPress={() => { setExpanded(false); onSelect(i); }} style={styles.row}>
              <Text style={index === i ? styles.link : styles.text}>{s.label}</Text>
              <Text style={styles.hint}>{s.done ? '已有内容' : '可按需进行'}</Text>
            </Pressable>
          ) : null)}
        </ScrollView>
      ) : null}
      <View style={styles.actions}>
        {prev >= 0 ? <Pressable accessibilityRole="button" accessibilityLabel="返回上一环节" onPress={() => onSelect(prev)}>
          <Text style={styles.link}>返回上一环节</Text></Pressable> : null}
        {next >= 0 ? <Pressable accessibilityRole="button" accessibilityLabel="下一环节 / 跳过" onPress={() => onSelect(next)}>
          <Text style={styles.link}>下一环节 / 跳过</Text></Pressable> : null}
        {stage.key === 'chapter' ? <Pressable accessibilityRole="button" accessibilityLabel="打开章节列表" onPress={onChapters}>
          <Text style={styles.link}>打开章节列表</Text></Pressable> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginHorizontal: spacing.lg, marginVertical: spacing.xs, padding: spacing.md,
    borderRadius: radius.md, backgroundColor: colors.surface, gap: spacing.xs },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontWeight: '700', fontSize: fontSize.md, flexShrink: 1 },
  hint: { color: colors.textMuted, fontSize: fontSize.sm },
  link: { color: colors.accent, fontSize: fontSize.sm, fontWeight: '700' },
  text: { color: colors.text, fontSize: fontSize.sm },
  list: { maxHeight: 180 },
  row: { paddingVertical: spacing.sm, flexDirection: 'row', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingTop: spacing.xs },
});
