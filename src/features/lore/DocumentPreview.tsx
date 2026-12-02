import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MarkdownView } from '../../components/MarkdownView';
import { RefPopover } from '../../components/RefPopover';
import { getDb } from '../../db/db';
import { getCategory } from '../../db/repos/categories';
import { ensureDocumentItem, getItem, listItemTitles } from '../../db/repos/items';
import type { LoreStackParamList } from '../../nav/types';
import { colors, spacing } from '../../theme/tokens';

type Nav = NativeStackNavigationProp<LoreStackParamList>;
type PopoverState = { id: string; name: string; content: string };

type Props = {
  categoryId: string;
};

/**
 * Read-only inline preview of a document-type category's single card, shown
 * inside the unified category page. Editing happens on the dedicated `ItemEdit`
 * screen; this reloads on focus so returning from the editor shows the latest
 * content.
 */
export function DocumentPreview({ categoryId }: Props) {
  const navigation = useNavigation<Nav>();

  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [nameById, setNameById] = useState<Map<string, string>>(() => new Map());
  const [popover, setPopover] = useState<PopoverState | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    const cat = await getCategory(db, categoryId);
    if (!cat) {
      setLoading(false);
      return;
    }
    const item = await ensureDocumentItem(db, cat);
    if (!item) {
      setLoading(false);
      return;
    }
    const titles = await listItemTitles(db, item.book_id);
    setContent(item.content_md);
    setNameById(new Map(titles.map(row => [row.id, row.title])));
    setLoading(false);
  }, [categoryId]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load().catch(error => {
        console.log('[Moxia] load document failed', error);
        setLoading(false);
      });
    }, [load]),
  );

  const handleRefPress = useCallback(async (id: string) => {
    const db = await getDb();
    const target = await getItem(db, id);
    if (!target) {
      return;
    }
    setPopover({ id: target.id, name: target.title, content: target.content_md });
  }, []);

  const handleOpenItem = useCallback(() => {
    const target = popover;
    setPopover(null);
    if (target) {
      navigation.push('ItemPreview', { itemId: target.id });
    }
  }, [popover, navigation]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MarkdownView
        value={content}
        itemNameById={nameById}
        onRefPress={handleRefPress}
        style={styles.preview}
      />

      <RefPopover
        visible={popover !== null}
        name={popover?.name ?? ''}
        content={popover?.content ?? ''}
        itemNameById={nameById}
        onOpenItem={handleOpenItem}
        onClose={() => setPopover(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  preview: {
    flex: 1,
  },
});
