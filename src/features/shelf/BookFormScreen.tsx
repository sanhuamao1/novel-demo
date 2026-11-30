import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BackButton } from '../../components/BackButton';
import { CheckIcon } from '../../components/CopyIcon';
import { Screen } from '../../components/Screen';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { AiIcon } from '../../nav/TabIcons';
import { getDb } from '../../db/db';
import { isAiConfigured } from '../../db/repos/aiConfigs';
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
  const toast = useToast();

  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<BookStatus>('writing');
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = title.trim().length > 0 && !submitting;

  const openBookIdea = useCallback(async () => {
    const db = await getDb();
    if (!(await isAiConfigured(db))) {
      toast.info('请先配置一个 AI 模型。');
      navigation.navigate('AiConfigList');
      return;
    }
    navigation.navigate('BookIdea');
  }, [navigation, toast]);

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
      toast.error(message);
      setSubmitting(false);
    }
  }, [canSubmit, title, status, selectBook, navigation, toast]);

  return (
    <Screen withBottomInset>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.title}>新建作品</Text>
        <Pressable
          onPress={() => {
            openBookIdea().catch(error => console.log('[Moxia] open book idea failed', error));
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="AI 起书">
          <AiIcon color={colors.accent} size={18} />
        </Pressable>
        <View style={styles.headerSpacer} />
        <Pressable
          onPress={() => {
            handleCreate().catch(error => console.log('[Moxia] create book failed', error));
          }}
          disabled={!canSubmit}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="创建并进入"
          style={({ pressed }) => [pressed && styles.confirmPressed]}>
          <CheckIcon color={canSubmit ? colors.accent : colors.textMuted} size={24} />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  headerSpacer: {
    flex: 1,
  },
  confirmPressed: {
    opacity: 0.6,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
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
});
