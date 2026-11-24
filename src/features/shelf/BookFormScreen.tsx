import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { TextField } from '../../components/TextField';
import { getDb } from '../../db/db';
import { createBookWithPresets } from '../../db/createBook';
import type { BookStatus } from '../../db/types';
import { BOOK_STATUS_LABEL, BOOK_STATUS_OPTIONS } from '../../lib/format';
import type { RootStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList, 'BookForm'>;

export function BookFormScreen() {
  const navigation = useNavigation<Nav>();
  const { selectBook } = useCurrentBook();

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<BookStatus>('writing');
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = title.trim().length > 0 && !submitting;

  const handleCreate = useCallback(async () => {
    if (!canSubmit) {
      return;
    }
    setSubmitting(true);
    try {
      const db = await getDb();
      const bookId = await createBookWithPresets(db, { title, status });
      await selectBook(bookId);
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log('[Moxia] create book failed', message);
      Alert.alert('创建失败', message);
      setSubmitting(false);
    }
  }, [canSubmit, title, status, selectBook, navigation]);

  return (
    <Screen withBottomInset>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={styles.back}>←</Text>
        </Pressable>
        <Text style={styles.title}>新建作品</Text>
        <Pressable
          onPress={() => Alert.alert('即将开放', 'AI 帮我起书将在后续版本提供。')}
          hitSlop={12}>
          <Text style={styles.ai}>AI</Text>
        </Pressable>
      </View>

      <Text style={styles.label}>书名 *</Text>
      <TextField
        value={title}
        onChangeText={setTitle}
        placeholder="给作品取个名字"
        autoFocus
        maxLength={60}
        returnKeyType="done"
      />

      <Text style={[styles.label, styles.labelSpaced]}>状态</Text>
      <View style={styles.statusRow}>
        {BOOK_STATUS_OPTIONS.map(option => {
          const active = option === status;
          return (
            <Pressable
              key={option}
              onPress={() => setStatus(option)}
              style={[styles.pill, active && styles.pillActive]}>
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {BOOK_STATUS_LABEL[option]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.hint}>作者、类型、一句话点题、简介，创建后可在「设定 · 作品」里写。</Text>

      <View style={styles.spacer} />
      <Button label="创建并进入" onPress={handleCreate} disabled={!canSubmit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  back: {
    color: colors.text,
    fontSize: 24,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  ai: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
  },
  labelSpaced: {
    marginTop: spacing.xl,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  pill: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  pillActive: {
    backgroundColor: colors.accent,
  },
  pillText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  pillTextActive: {
    color: colors.onAccent,
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginTop: spacing.xl,
  },
  spacer: {
    flex: 1,
  },
});
