import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import { spacing } from '../../theme/tokens';

export function OutlineHomeScreen() {
  const insets = useSafeAreaInsets();
  return (
    <PlaceholderScreen
      title="大纲"
      subtitle="M0 骨架 · 大纲 / 事件胶囊将在 M5 接入。"
      style={{ paddingTop: insets.top + spacing.lg }}
    />
  );
}
