import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getDb } from '../db/db';
import { applyRename, prepareRename, type RenamePreview, type RenameTarget } from '../db/repos/renameOperations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  messageId: string;
  bookId: string;
  proposal: { cardId: string; newTitle: string; keepOldAlias: boolean };
};

const keyOf = (target: Pick<RenameTarget, 'type' | 'id' | 'field'>) =>
  `${target.type}:${target.id}:${target.field}`;

export function RenameProposal({ messageId, bookId, proposal }: Props) {
  const { cardId, newTitle, keepOldAlias } = proposal;
  const [preview, setPreview] = useState<RenamePreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getDb().then(db => prepareRename(db, { messageId, bookId, cardId, newTitle, keepOldAlias })).then(value => {
      if (!active) return;
      setPreview(value);
      setSelected(new Set(value.targets.filter(target => target.selected).map(keyOf)));
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '预览失败'); });
    return () => { active = false; };
  }, [messageId, bookId, cardId, newTitle, keepOldAlias]);

  const confirm = async () => {
    if (!preview || busy) return;
    setBusy(true);
    setError('');
    try {
      const db = await getDb();
      const result = await applyRename(db, preview.id,
        preview.targets.filter(target => selected.has(keyOf(target))).map(target => ({
          type: target.type, id: target.id, field: target.field,
        })));
      setPreview(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '改名失败');
    } finally { setBusy(false); }
  };

  return <View style={styles.panel}>
    <Text style={styles.title}>改名预览</Text>
    {preview ? <>
      <Text style={styles.name}>{preview.oldTitle} → {preview.newTitle}</Text>
      <Text style={styles.detail}>{preview.keepOldAlias ? '保留旧名作为别名' : '不保留旧名别名'}</Text>
      {preview.targets.map(target => {
        const checked = selected.has(keyOf(target));
        return <Pressable key={keyOf(target)} disabled={preview.applied || busy}
          accessibilityRole="checkbox" accessibilityState={{ checked }}
          onPress={() => setSelected(current => {
            const next = new Set(current);
            if (next.has(keyOf(target))) next.delete(keyOf(target)); else next.add(keyOf(target));
            return next;
          })} style={styles.row}>
          <Text style={styles.detail}>{checked ? '☑' : '□'} {target.title} · {target.field === 'outline' ? '章纲' : '正文'} · {target.count} 处{target.confirmed ? ' · 已确认引用' : ' · 同词候选'}</Text>
        </Pressable>;
      })}
      {preview.applied ? <Text style={styles.done}>已完成改名</Text>
        : <Pressable accessibilityRole="button" disabled={busy} onPress={confirm} style={styles.button}>
          <Text style={styles.buttonText}>{busy ? '正在保存…' : '确认改名与所选同步'}</Text>
        </Pressable>}
    </> : <Text style={styles.detail}>{error || '正在生成预览…'}</Text>}
    {preview && error ? <Text style={styles.error}>{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  panel: { padding: spacing.md, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.md, fontWeight: '700' },
  name: { color: colors.text, fontSize: fontSize.md },
  detail: { color: colors.textMuted, fontSize: fontSize.sm },
  row: { paddingVertical: spacing.xs },
  button: { backgroundColor: colors.accent, padding: spacing.sm, borderRadius: radius.sm },
  buttonText: { color: colors.text, textAlign: 'center', fontWeight: '700' },
  done: { color: colors.accent, fontSize: fontSize.sm },
  error: { color: colors.danger, fontSize: fontSize.sm },
});
