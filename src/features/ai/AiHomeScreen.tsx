import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import { spacing } from '../../theme/tokens';

export function AiHomeScreen() {
  const insets = useSafeAreaInsets();
  return (
    <PlaceholderScreen
      title="AI"
      subtitle="M0 骨架 · 会话与流式将在 M7 接入。"
      style={{ paddingTop: insets.top + spacing.lg }}
    />
  );
}
