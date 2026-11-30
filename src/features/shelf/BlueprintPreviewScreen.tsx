import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionSheet, type ActionSheetItem } from '../../components/ActionSheet';
import { BackButton } from '../../components/BackButton';
import { BlueprintCards } from '../../components/BlueprintCards';
import { TextField } from '../../components/TextField';
import { useToast } from '../../components/Toast';
import { getDb } from '../../db/db';
import { getMessage } from '../../db/repos/aiMessages';
import { setTitle as setSessionTitle } from '../../db/repos/aiSessions';
import { listCategories } from '../../db/repos/categories';
import { createBookWithPresets } from '../../db/createBook';
import { PRESET_CATEGORIES } from '../../db/presets';
import type { BookStatus } from '../../db/types';
import { adoptCards } from '../../lib/adoptCards';
import type { ParsedCard } from '../../lib/cards';
import { parseReply } from '../../lib/reply';
import { BOOK_STATUS_LABEL, BOOK_STATUS_OPTIONS } from '../../lib/format';
import type { RootStackParamList } from '../../nav/types';
import { useCurrentBook } from '../../state/CurrentBookContext';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'Blueprint'>;

const PRESET_NAMES = PRESET_CATEGORIES.map(category => category.name);

function cleanBookTitle(raw: string): string {
  return raw.replace(/^《\s*/, '').replace(/\s*》$/, '').trim();
}

export function BlueprintPreviewScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const toast = useToast();
  const { selectBook } = useCurrentBook();

  const [items, setItems] = useState<ParsedCard[]>([]);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<BookStatus>('writing');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const db = await getDb();
      const message = await getMessage(db, route.params.messageId);
      if (!message) {
        setLoading(false);
        return;
      }
      setSessionId(message.session_id);
      const reply = parseReply(message.content);
      if (reply.type === 'cards') {
        setItems(reply.items);
        setChecked(new Set(reply.items.map((_, index) => index)));
        const work = reply.items.find(card => card.categoryName === '作品');
        setTitle(work ? cleanBookTitle(work.title) || '新作品' : '新作品');
      }
      setLoading(false);
    })().catch(error => {
      console.log('[Moxia] load blueprint failed', error);
      setLoading(false);
    });
  }, [route.params.messageId]);

  const effectiveName = useCallback(
    (index: number) => overrides[index] ?? items[index]?.categoryName ?? '',
    [overrides, items],
  );

  const toggle = (index: number) => {
    setChecked(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const categoryItems: ActionSheetItem[] = useMemo(
    () =>
      PRESET_NAMES.map(name => ({
        label: name,
        onPress: () => {
          const index = pickerIndex;
          setPickerIndex(null);
          if (index === null) {
            return;
          }
          setOverrides(prev => ({ ...prev, [index]: name }));
          setChecked(prev => new Set(prev).add(index));
        },
      })),
    [pickerIndex],
  );

  const handleCreate = useCallback(async () => {
    if (creating) {
      return;
    }
    const finalTitle = title.trim();
    if (!finalTitle) {
      toast.error('请填写书名');
      return;
    }
    const chosen = [...checked]
      .map(index => ({
        item: items[index],
        categoryName: effectiveName(index),
      }))
      .filter(entry => entry.item && PRESET_NAMES.includes(entry.categoryName));
    if (chosen.length === 0) {
      toast.error('请至少勾选一张卡片');
      return;
    }
    setCreating(true);
    try {
      const db = await getDb();
      const bookId = await createBookWithPresets(db, { title: finalTitle, status });
      const categories = await listCategories(db, bookId);
      const idByName = new Map(categories.map(category => [category.name, category.id]));
      const adopt = chosen
        .map(entry => {
          const categoryId = idByName.get(entry.categoryName);
          return categoryId
            ? { categoryId, title: entry.item.title, contentMd: entry.item.contentMd }
            : null;
        })
        .filter((entry): entry is { categoryId: string; title: string; contentMd: string } =>
          entry !== null,
        );
      await adoptCards(db, { bookId, items: adopt });
      if (sessionId) {
        await setSessionTitle(db, sessionId, finalTitle);
      }
      await selectBook(bookId);
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '创建失败，请重试。');
      setCreating(false);
    }
  }, [creating, title, status, checked, items, effectiveName, sessionId, selectBook, navigation, toast]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.sm }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>蓝图预览</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}>
        <Text style={styles.label}>书名</Text>
        <TextField value={title} onChangeText={setTitle} placeholder="给作品取个名字" maxLength={60} />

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

        <Text style={[styles.label, styles.labelSpaced]}>
          卡片（{checked.size}/{items.length}）
        </Text>
        {items.length === 0 ? (
          <Text style={styles.empty}>这份蓝图没有卡片。</Text>
        ) : (
          <BlueprintCards
            cards={items}
            categoryNameOf={effectiveName}
            selectable
            checked={checked}
            onToggle={toggle}
            onPickCategory={setPickerIndex}
          />
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Pressable
          onPress={handleCreate}
          disabled={creating}
          style={[styles.createButton, creating && styles.disabled]}>
          <Text style={styles.createText}>{creating ? '创建中…' : '创建作品'}</Text>
        </Pressable>
      </View>

      <ActionSheet
        visible={pickerIndex !== null}
        items={categoryItems}
        onClose={() => setPickerIndex(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
  },
  labelSpaced: {
    marginTop: spacing.lg,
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
  empty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  createButton: {
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  createText: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.5,
  },
});
