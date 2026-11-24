import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import { ensureDocumentItem, getItem, saveItem } from '../../db/repos/items';
import type { CategoryRow, LoreItemRow } from '../../db/types';
import type { LoreStackParamList } from '../../nav/types';
import { colors, fontSize, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList, 'ItemEdit'>;
type Route = RouteProp<LoreStackParamList, 'ItemEdit'>;

export function ItemEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { itemId, categoryId } = route.params;

  const [category, setCategory] = useState<CategoryRow | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const itemRef = useRef<LoreItemRow | null>(null);
  const titleRef = useRef('');
  const contentRef = useRef('');
  const originalRef = useRef({ title: '', content: '' });
  const loadedRef = useRef(false);
  const allowLeaveRef = useRef(false);

  const load = useCallback(async () => {
    const db = await getDb();
    let item: LoreItemRow | null = null;
    let catId = categoryId ?? null;

    if (itemId) {
      item = await getItem(db, itemId);
      if (item) {
        catId = item.category_id;
      }
    }
    if (!catId) {
      loadedRef.current = true;
      setLoading(false);
      return;
    }
    const cat = await getCategory(db, catId);
    if (!cat) {
      loadedRef.current = true;
      setLoading(false);
      return;
    }
    if (!item) {
      item = await ensureDocumentItem(db, cat);
    }
    if (!item) {
      loadedRef.current = true;
      setLoading(false);
      return;
    }

    itemRef.current = item;
    setCategory(cat);
    setTitle(item.title);
    setContent(item.content_md);
    titleRef.current = item.title;
    contentRef.current = item.content_md;
    originalRef.current = { title: item.title, content: item.content_md };
    loadedRef.current = true;
    setLoading(false);
  }, [itemId, categoryId]);

  useEffect(() => {
    load().catch(error => {
      console.log('[Moxia] load item failed', error);
      setLoading(false);
    });
  }, [load]);

  const isDirty = useCallback(() => {
    if (!loadedRef.current) {
      return false;
    }
    const trimmed = titleRef.current.trim() || '未命名';
    return trimmed !== originalRef.current.title || contentRef.current !== originalRef.current.content;
  }, []);

  const save = useCallback(async () => {
    const item = itemRef.current;
    if (!item || saving) {
      return;
    }
    setSaving(true);
    try {
      const db = await getDb();
      const trimmed = titleRef.current.trim() || '未命名';
      await saveItem(db, { id: item.id, title: trimmed, contentMd: contentRef.current });
      originalRef.current = { title: trimmed, content: contentRef.current };
      setTitle(trimmed);
      titleRef.current = trimmed;
      allowLeaveRef.current = true;
      navigation.goBack();
    } catch (error) {
      console.log('[Moxia] save item failed', error);
      Alert.alert('保存失败', '请稍后重试。');
      setSaving(false);
    }
  }, [saving, navigation]);

  // Intercept back navigation to warn about unsaved changes.
  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', event => {
      if (allowLeaveRef.current || !isDirty()) {
        return;
      }
      event.preventDefault();
      Alert.alert('放弃修改？', '当前卡片有未保存的更改。', [
        { text: '取消', style: 'cancel' },
        {
          text: '直接放弃',
          style: 'destructive',
          onPress: () => {
            allowLeaveRef.current = true;
            navigation.dispatch(event.data.action);
          },
        },
        {
          text: '保存并返回',
          onPress: async () => {
            const item = itemRef.current;
            if (item) {
              const db = await getDb();
              const trimmed = titleRef.current.trim() || '未命名';
              await saveItem(db, { id: item.id, title: trimmed, contentMd: contentRef.current });
              originalRef.current = { title: trimmed, content: contentRef.current };
            }
            allowLeaveRef.current = true;
            navigation.dispatch(event.data.action);
          },
        },
      ]);
    });
    return sub;
  }, [navigation, isDirty]);

  const handleChangeTitle = useCallback((value: string) => {
    titleRef.current = value;
    setTitle(value);
  }, []);

  const handleChangeContent = useCallback((value: string) => {
    contentRef.current = value;
    setContent(value);
  }, []);

  if (loading) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!itemRef.current) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.missing}>卡片不存在或已删除。</Text>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Text style={styles.headerAction}>返回</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <TextInput
          style={styles.headerTitle}
          value={title}
          onChangeText={handleChangeTitle}
          placeholder={category?.name || '卡片名称'}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          numberOfLines={1}
          autoCorrect={false}
        />
        <Pressable onPress={save} disabled={saving} hitSlop={10}>
          <Text style={[styles.headerAction, saving && styles.headerActionDisabled]}>
            {saving ? '保存中…' : '保存'}
          </Text>
        </Pressable>
      </View>

      <TextInput
        style={styles.editor}
        value={content}
        onChangeText={handleChangeContent}
        placeholder="写下这张卡片的内容…"
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.accent}
        multiline
        textAlignVertical="top"
        scrollEnabled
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
    gap: spacing.md,
  },
  missing: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  headerTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '700',
    paddingVertical: 0,
  },
  headerAction: {
    color: colors.accent,
    fontSize: fontSize.md,
    fontWeight: '700',
  },
  headerActionDisabled: {
    opacity: 0.5,
  },
  editor: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 26,
  },
});
