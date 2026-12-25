import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { getDb, resetDb } from '../db/db';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type BootStatus = 'loading' | 'ready' | 'error';

type Props = {
  children: ReactNode;
};

export function BootGate({ children }: Props) {
  const [status, setStatus] = useState<BootStatus>('loading');
  const [error, setError] = useState<string | null>(null);

  const boot = useCallback(() => {
    setStatus('loading');
    setError(null);
    getDb()
      .then(() => setStatus('ready'))
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        console.log('[Moxia] boot failed', message);
        setError(message);
        setStatus('error');
      });
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const handleClearData = useCallback(() => {
    Alert.alert('重建本地数据库', '将清除所有作品、章节、卡片、会话、模板、模型配置和应用设置。此操作无法撤销。', [
      { text: '取消', style: 'cancel' },
      { text: '清空并重建', style: 'destructive', onPress: () => {
        try {
          resetDb();
          boot();
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      } },
    ]);
  }, [boot]);

  if (status === 'ready') {
    return <>{children}</>;
  }

  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>正在初始化本地数据库…</Text>
      </View>
    );
  }

  return (
    <View style={styles.center}>
      <Text style={styles.errorTitle}>初始化失败</Text>
      <Text style={styles.errorBody}>数据库未能打开或迁移失败。</Text>
      {error ? <Text style={styles.errorDetail}>{error}</Text> : null}
      <View style={styles.actions}>
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          onPress={boot}>
          <Text style={styles.buttonText}>重试</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.button, styles.dangerButton, pressed && styles.buttonPressed]}
          onPress={handleClearData}>
          <Text style={styles.buttonText}>清空数据</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: spacing.lg,
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  errorTitle: {
    color: colors.danger,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  errorBody: {
    color: colors.text,
    fontSize: fontSize.sm,
    marginTop: spacing.md,
  },
  errorDetail: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  dangerButton: {
    backgroundColor: colors.danger,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    color: colors.onAccent,
    fontWeight: '700',
    fontSize: fontSize.md,
  },
});
