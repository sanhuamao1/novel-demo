import { useCallback, useState } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getDb } from '../db/db';
import { getBook } from '../db/repos/books';
import { useCurrentBook } from '../state/CurrentBookContext';
import { colors, fontSize } from '../theme/tokens';

type Props = { style?: StyleProp<TextStyle> };

/**
 * The current book's title, refreshed whenever the screen regains focus so a
 * rename made elsewhere (e.g. via the "作品" card) shows up on return.
 * The title is required at creation, so there is no placeholder fallback.
 */
export function BookTitle({ style }: Props) {
  const { bookId } = useCurrentBook();
  const [title, setTitle] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!bookId) {
        setTitle('');
        return;
      }
      getDb()
        .then(db => getBook(db, bookId))
        .then(book => {
          if (active) {
            setTitle(book?.title ?? '');
          }
        })
        .catch(error => console.log('[Moxia] load book title failed', error));
      return () => {
        active = false;
      };
    }, [bookId]),
  );

  return (
    <Text style={[styles.title, style]} numberOfLines={1}>
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
});
