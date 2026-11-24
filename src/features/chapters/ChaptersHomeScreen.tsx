import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

export function ChaptersHomeScreen() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');

  return (
    <PlaceholderScreen
      title="章节"
      subtitle="M0 骨架 · 保活验证：输入文字后切到其它 Tab 再回来，内容应仍在。"
      style={{ paddingTop: insets.top + spacing.lg }}>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder="在这里输入，用来验证 Tab 保活"
        placeholderTextColor={colors.textMuted}
        multiline
      />
      <Text style={styles.hint}>已输入 {text.length} 字</Text>
    </PlaceholderScreen>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.sm,
  },
});
