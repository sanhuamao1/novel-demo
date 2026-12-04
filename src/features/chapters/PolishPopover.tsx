import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { runPolish } from '../../ai/polishRuntime';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

type Props = {
  visible: boolean;
  bookId: string;
  chapterId: string;
  capabilityKey: string | null;
  selection: string;
  onClose: () => void;
  /** Persist a snapshot + replace the selection; throw to keep the popover open. */
  onAdopt: (result: string) => Promise<void>;
};

/**
 * Bottom sheet for an in-place polish of the editor's selected text. Streams a
 * one-off reply (no session, no persistence) and replaces the selection only on
 * 「采纳」. Closing or stopping discards the result.
 */
export function PolishPopover({
  visible,
  bookId,
  chapterId,
  capabilityKey,
  selection,
  onClose,
  onAdopt,
}: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [result, setResult] = useState('');
  const [direction, setDirection] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adopting, setAdopting] = useState(false);

  const abortRef = useRef<(() => void) | null>(null);
  const resultRef = useRef('');
  const mountedRef = useRef(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      abortRef.current?.();
      abortRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.();
    abortRef.current = null;
    setStreaming(false);
  }, []);

  const run = useCallback(
    (steer: string) => {
      if (!capabilityKey || !selection.trim()) {
        return;
      }
      abortRef.current?.();
      resultRef.current = '';
      setResult('');
      setError(null);
      setStreaming(true);
      abortRef.current = runPolish({
        bookId,
        chapterId,
        capabilityKey,
        selection,
        direction: steer,
        onDelta: delta => {
          if (!mountedRef.current) {
            return;
          }
          resultRef.current += delta;
          setResult(resultRef.current);
        },
        onDone: () => {
          if (!mountedRef.current) {
            return;
          }
          abortRef.current = null;
          setStreaming(false);
        },
        onError: nextError => {
          if (!mountedRef.current) {
            return;
          }
          abortRef.current = null;
          setStreaming(false);
          setError(nextError.message);
        },
      });
    },
    [bookId, chapterId, capabilityKey, selection],
  );

  // Auto-run once when opened for a new selection; abort on close/replacement.
  useEffect(() => {
    if (!visible) {
      abortRef.current?.();
      abortRef.current = null;
      setStreaming(false);
      return;
    }
    if (!capabilityKey || !selection.trim()) {
      return;
    }
    setDirection('');
    run('');
    return () => {
      abortRef.current?.();
      abortRef.current = null;
    };
  }, [visible, capabilityKey, selection, run]);

  const handleClose = () => {
    stop();
    onClose();
  };

  const handleAdopt = async () => {
    const text = result.trim();
    if (!text || adopting) {
      return;
    }
    stop();
    setAdopting(true);
    try {
      await onAdopt(text);
      onClose();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '采纳失败');
    } finally {
      setAdopting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView behavior="padding" style={styles.sheetWrap}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
            <View style={styles.header}>
              <Text style={styles.headerTitle}>润色</Text>
              <Pressable onPress={handleClose} hitSlop={10} style={styles.closeButton}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: height * 0.42 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>原文</Text>
              <View style={styles.box}>
                <Text style={styles.sourceText} selectable>
                  {selection}
                </Text>
              </View>

              <View style={styles.resultHeader}>
                <Text style={styles.label}>结果</Text>
                <Pressable
                  onPress={handleAdopt}
                  disabled={!result.trim() || streaming || adopting}
                  hitSlop={8}>
                  <Text
                    style={[
                      styles.adoptText,
                      (!result.trim() || streaming || adopting) && styles.adoptDisabled,
                    ]}>
                    {adopting ? '采纳中…' : '采纳'}
                  </Text>
                </Pressable>
              </View>
              <View style={[styles.box, styles.resultBox]}>
                {result ? (
                  <Text style={styles.resultText} selectable>
                    {result}
                    {streaming ? <Text style={styles.cursor}>▍</Text> : null}
                  </Text>
                ) : (
                  <Text style={styles.placeholder}>
                    {streaming ? '生成中…' : '还没有结果'}
                  </Text>
                )}
              </View>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>

            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={direction}
                onChangeText={setDirection}
                placeholder="补充方向（可选）"
                placeholderTextColor={colors.textMuted}
                selectionColor={colors.accent}
                editable={!streaming}
              />
              <Pressable
                onPress={() => {
                  if (streaming) {
                    stop();
                  } else {
                    run(direction);
                  }
                }}
                style={[styles.sendButton, streaming && styles.stopButton]}>
                <Text style={[styles.sendLabel, streaming && styles.stopLabel]}>
                  {streaming ? '停止' : '发送'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheetWrap: {
    width: '100%',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  closeButton: {
    padding: spacing.xs,
  },
  closeText: {
    color: colors.textMuted,
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  box: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  sourceText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 22,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  resultBox: {
    minHeight: 120,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  resultText: {
    color: colors.text,
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  placeholder: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  cursor: {
    color: colors.accent,
    fontSize: fontSize.md,
  },
  error: {
    color: colors.danger,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
  },
  adoptText: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  adoptDisabled: {
    color: colors.textMuted,
    opacity: 0.5,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  input: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: fontSize.md,
    backgroundColor: colors.surfaceAlt,
  },
  sendButton: {
    height: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  stopButton: {
    backgroundColor: colors.surfaceAlt,
  },
  sendLabel: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  stopLabel: {
    color: colors.text,
  },
});
