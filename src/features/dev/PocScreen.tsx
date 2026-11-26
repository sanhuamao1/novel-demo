import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';
import { GraphPoc } from './GraphPoc';
import { LibsPoc } from './LibsPoc';
import { ReorderPoc } from './ReorderPoc';
import { SelectionMenuPoc } from './SelectionMenuPoc';
import { SsePoc } from './SsePoc';

type PocKey = 'menu' | 'reorder' | 'graph' | 'sse' | 'libs';

const POCS: { key: PocKey; label: string }[] = [
  { key: 'menu', label: '菜单' },
  { key: 'reorder', label: '拖拽' },
  { key: 'graph', label: '关系图' },
  { key: 'sse', label: 'SSE' },
  { key: 'libs', label: '库' },
];

function renderPoc(key: PocKey) {
  switch (key) {
    case 'menu':
      return <SelectionMenuPoc />;
    case 'reorder':
      return <ReorderPoc />;
    case 'graph':
      return <GraphPoc />;
    case 'sse':
      return <SsePoc />;
    case 'libs':
      return <LibsPoc />;
  }
}

export function PocScreen() {
  const [active, setActive] = useState<PocKey>('menu');
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
        style={styles.tabsWrap}>
        {POCS.map(poc => {
          const isActive = poc.key === active;
          return (
            <Pressable
              key={poc.key}
              onPress={() => setActive(poc.key)}
              style={[styles.tab, isActive && styles.tabActive]}>
              <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{poc.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.body, { paddingBottom: insets.bottom }]}>{renderPoc(active)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  tabsWrap: {
    flexGrow: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabs: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  tab: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  tabActive: {
    backgroundColor: colors.accent,
  },
  tabText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.onAccent,
  },
  body: {
    flex: 1,
  },
});
