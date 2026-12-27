import { useCallback, useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { ChevronIcon } from './CopyIcon';
import { SearchIcon } from './SearchIcon';
import { SearchInput } from './SearchInput';

type Props<T extends string> = {
  tabs: readonly { id: T; name: string }[];
  activeId: T;
  onChange: (id: T) => void;
  onExpand?: () => void;
  query: string;
  onQuery: (text: string) => void;
  placeholder: string;
  onAdd: () => void;
  addLabel: string;
  addRef?: Ref<ComponentRef<typeof Pressable>>;
};

export function TopTabBar<T extends string>({
  tabs, activeId, onChange, onExpand, query, onQuery, placeholder, onAdd, addLabel, addRef,
}: Props<T>) {
  const [searching, setSearching] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<T, LayoutRectangle>());
  const width = useRef(0);
  const offset = useRef(0);

  // Preserve the scroll position unless the selected category is clipped.
  const reveal = useCallback(() => {
    const tab = positions.current.get(activeId);
    if (!tab || !width.current) return;
    const left = tab.x - offset.current;
    if (left >= 0 && left + tab.width <= width.current) return;
    const x = tab.x - Math.max(0, (width.current - tab.width) / 2);
    scroll.current?.scrollTo({ x: Math.max(0, x), animated: false });
  }, [activeId]);
  useEffect(reveal, [reveal]);

  if (searching) {
    return (
      <View style={styles.bar}>
        <SearchInput autoFocus value={query} onChangeText={onQuery}
          placeholder={placeholder} style={styles.input} />
        <Pressable style={styles.action} onPress={() => { onQuery(''); setSearching(false); }}>
          <Text style={styles.cancel}>取消</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.bar}>
      <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false}
        style={styles.tabs} contentContainerStyle={styles.track}
        onLayout={event => { width.current = event.nativeEvent.layout.width; reveal(); }}
        onContentSizeChange={reveal} scrollEventThrottle={16}
        onScroll={event => { offset.current = event.nativeEvent.contentOffset.x; }}>
        {tabs.map(tab => {
          const active = tab.id === activeId;
          return (
            <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
              style={styles.tab} onPress={() => onChange(tab.id)}
              onLayout={event => {
                positions.current.set(tab.id, event.nativeEvent.layout);
                if (active) reveal();
              }}>
              <Text numberOfLines={1} style={[styles.label, active && styles.active]}>{tab.name}</Text>
              {active && <View style={styles.line} />}
            </Pressable>
          );
        })}
      </ScrollView>
      {onExpand && (
        <Pressable accessibilityRole="button" accessibilityLabel="全部分类" style={styles.action} onPress={onExpand}>
          <ChevronIcon color={colors.textMuted} size={20} open />
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="搜索" style={styles.action}
        onPress={() => { offset.current = 0; setSearching(true); }}>
        <SearchIcon color={colors.textMuted} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={addLabel} ref={addRef} onPress={onAdd} style={styles.action}>
        <View style={styles.add}><Text style={styles.plus}>＋</Text></View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', height: 56,
    paddingLeft: spacing.md, paddingRight: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  tabs: { flex: 1 },
  track: { gap: spacing.md },
  tab: { height: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xs },
  label: { fontSize: fontSize.md, color: colors.textMuted, fontWeight: '600', maxWidth: 152 },
  active: { color: colors.accent },
  line: { position: 'absolute', bottom: 0, height: 3, width: 20, borderRadius: 2, backgroundColor: colors.accent },
  action: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  add: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  plus: { color: colors.onAccent, fontSize: fontSize.lg, fontWeight: '800' },
  input: { flex: 1, marginHorizontal: spacing.xs },
  cancel: { fontSize: fontSize.sm, color: colors.accent },
});
