import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getDb } from '../db/db';
import { listEventsByVolume, type VolumeEvent } from '../db/repos/eventChapters';
import { colors, fontSize, spacing } from '../theme/tokens';
import { NarrativeAction } from './NarrativeUI';

/** Read-only event list derived from the volume's chapters. */
export function VolumeEvents({
  volumeId,
  onOpenEvent,
  onOpenChapter,
}: {
  volumeId: string;
  onOpenEvent: (id: string) => void;
  onOpenChapter: (id: string) => void;
}) {
  const [events, setEvents] = useState<VolumeEvent[]>([]);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setEvents([]);
      setFailed(false);
      getDb()
        .then(db => listEventsByVolume(db, volumeId))
        .then(rows => {
          if (active) setEvents(rows);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
      return () => {
        active = false;
      };
    }, [volumeId]),
  );

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>关联事件 · {events.length}</Text>
      {failed ? <Text style={styles.hint}>事件加载失败，请重新打开篇纲。</Text> : null}
      {!failed && events.length === 0 ? (
        <Text style={styles.hint}>暂无关联事件。可在所属章节中关联事件。</Text>
      ) : null}
      {events.map(event => (
        <View key={event.eventId} style={styles.row}>
          <Pressable accessibilityRole="button" onPress={() => onOpenEvent(event.eventId)}>
            <Text style={styles.title}>{event.title}</Text>
          </Pressable>
          <View style={styles.chapters}>
            {event.chapters.map(chapter => <NarrativeAction key={chapter.id} label={chapter.title}
              onPress={() => onOpenChapter(chapter.id)} />)}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: spacing.md, gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.md, fontWeight: '700' },
  row: { gap: 2, paddingVertical: spacing.xs },
  chapters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  title: { color: colors.accent, fontSize: fontSize.sm, fontWeight: '600' },
  hint: { color: colors.textMuted, fontSize: fontSize.xs },
});
