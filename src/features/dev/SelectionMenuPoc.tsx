import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { addSelectionListener, installSelectionActions } from '../../native/selectionMenu';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

const SAMPLE = '夜色沉沉，李长风提刀立于城头。\n远处灯火明灭，旧识未至。';

export function SelectionMenuPoc() {
  const [installed, setInstalled] = useState(false);
  const [last, setLast] = useState<{ actionId: string; text: string } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setInstalled(installSelectionActions([{ id: 'polish', label: '润色' }]));
    }, 600);

    const off = addSelectionListener(event => {
      setLast({ actionId: event.actionId, text: event.text });
    });

    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.status, installed ? styles.statusOk : styles.statusWarn]}>
        {installed ? '已安装「润色」菜单项' : '未安装（非 Android 或原生模块缺失）'}
      </Text>
      <Text style={styles.hint}>
        长按选中下面文字，系统菜单应出现「润色」；同时验证剪切 / 复制 / 粘贴仍正常。
      </Text>

      <TextInput
        style={styles.input}
        multiline
        defaultValue={SAMPLE}
        selectTextOnFocus
        selectionColor={colors.accent}
      />

      <Text style={styles.result}>
        {last ? `回调：${last.actionId} · 「${last.text}」` : '等待选中菜单回调…'}
      </Text>
      <Text style={styles.note}>
        若剪切 / 复制 / 粘贴失效或自定义项不出现，则 PoC 失败，降级为键盘上方浮动工具条。
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
  },
  status: {
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  statusOk: {
    color: colors.success,
  },
  statusWarn: {
    color: colors.warning,
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: spacing.sm,
    lineHeight: 20,
  },
  input: {
    marginTop: spacing.md,
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: fontSize.md,
    padding: spacing.md,
    textAlignVertical: 'top',
  },
  result: {
    color: colors.accent,
    fontSize: fontSize.sm,
    marginTop: spacing.md,
  },
  note: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.lg,
    lineHeight: 18,
  },
});
