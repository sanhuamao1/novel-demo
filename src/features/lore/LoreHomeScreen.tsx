import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import { spacing } from '../../theme/tokens';

export function LoreHomeScreen() {
  const insets = useSafeAreaInsets();
  return (
    <PlaceholderScreen
      title="设定"
      subtitle="M0 骨架 · 分类宫格与卡片将在 M2 接入。"
      style={{ paddingTop: insets.top + spacing.lg }}
    />
  );
}
