import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AnswerPayload, ReplyQuestion } from '../lib/question';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  question: ReplyQuestion;
  answered?: boolean;
  /** The user message that answered this question (used to highlight choices). */
  answerText?: string;
  onAnswer: (payload: AnswerPayload) => void;
  onReroll?: () => void;
};

/**
 * Renders an AI `question` reply as an interactive choice card.
 * - single choice: tap an option to submit
 * - multiple: tick options then confirm
 * - custom: inline free-text input (when `allowCustom`)
 * - reroll: only when `allowCustom` is false (fixed options)
 */
export function QuestionCard({
  question,
  answered = false,
  answerText,
  onAnswer,
  onReroll,
}: Props) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState('');

  const chosenLabels = useMemo(() => {
    const out = new Set<string>();
    if (answerText) {
      for (const option of question.options) {
        if (answerText.includes(option.label)) {
          out.add(option.label);
        }
      }
    }
    return out;
  }, [answerText, question.options]);

  const submitSingle = (label: string) => {
    if (answered) {
      return;
    }
    onAnswer({ labels: [label] });
  };

  const toggle = (index: number) => {
    if (answered) {
      return;
    }
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const submitMultiple = () => {
    if (answered) {
      return;
    }
    const labels = [...selected]
      .sort((a, b) => a - b)
      .map(index => question.options[index]?.label)
      .filter((label): label is string => Boolean(label));
    if (labels.length === 0) {
      return;
    }
    onAnswer({ labels });
  };

  const submitCustom = () => {
    if (answered) {
      return;
    }
    const text = custom.trim();
    if (!text) {
      return;
    }
    onAnswer({ labels: [], custom: text });
  };

  const showCustomInput = question.allowCustom && customOpen && !answered;

  return (
    <View style={styles.container}>
      <Text style={styles.topic}>{question.topic}</Text>
      <Text style={styles.question}>{question.question}</Text>

      <View style={styles.options}>
        {question.options.map((option, index) => {
          const active = answered
            ? chosenLabels.has(option.label)
            : selected.has(index);
          return (
            <Pressable
              key={`${index}-${option.label}`}
              onPress={() => (question.multiple ? toggle(index) : submitSingle(option.label))}
              disabled={answered}
              style={({ pressed }) => [
                styles.option,
                active && styles.optionActive,
                answered && styles.optionDisabled,
                pressed && !answered && styles.pressed,
              ]}>
              <View
                style={[
                  question.multiple ? styles.checkbox : styles.radio,
                  active && styles.markOn,
                ]}>
                {active ? <Text style={styles.markText}>{question.multiple ? '✓' : '●'}</Text> : null}
              </View>
              <View style={styles.optionText}>
                <View style={styles.optionLabelRow}>
                  <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>
                    {option.label}
                  </Text>
                  {option.recommended ? <Text style={styles.recommend}>★推荐</Text> : null}
                </View>
                {option.desc ? <Text style={styles.optionDesc}>{option.desc}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {showCustomInput ? (
        <View style={styles.customRow}>
          <TextInput
            style={styles.customInput}
            value={custom}
            onChangeText={setCustom}
            placeholder="自定义…"
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            autoCorrect={false}
          />
          <Pressable
            onPress={submitCustom}
            disabled={!custom.trim()}
            style={[styles.customSubmit, !custom.trim() && styles.disabled]}>
            <Text style={styles.customSubmitText}>确定</Text>
          </Pressable>
        </View>
      ) : null}

      {answered ? null : (
        <View style={styles.footer}>
          {question.allowCustom && !customOpen ? (
            <Pressable onPress={() => setCustomOpen(true)} hitSlop={6}>
              <Text style={styles.link}>自定义…</Text>
            </Pressable>
          ) : null}
          {question.multiple ? (
            <Pressable
              onPress={submitMultiple}
              disabled={selected.size === 0}
              style={[styles.confirm, selected.size === 0 && styles.disabled]}>
              <Text style={styles.confirmText}>确定</Text>
            </Pressable>
          ) : null}
          <View style={styles.footerSpacer} />
          {!question.allowCustom && onReroll ? (
            <Pressable onPress={onReroll} hitSlop={6}>
              <Text style={styles.link}>换一组</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => onAnswer({ labels: [], skipped: true })} hitSlop={6}>
            <Text style={styles.skip}>跳过，由你决定</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    alignSelf: 'stretch',
  },
  topic: {
    alignSelf: 'flex-start',
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
    backgroundColor: 'rgba(56,189,248,0.14)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  question: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '700',
    lineHeight: 22,
  },
  options: {
    gap: spacing.sm,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  optionActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  optionDisabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.8,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  markOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  markText: {
    color: colors.onAccent,
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 12,
  },
  optionText: {
    flex: 1,
    gap: 2,
  },
  optionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  optionLabel: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  optionLabelActive: {
    color: colors.accent,
  },
  recommend: {
    color: colors.success,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  optionDesc: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  customInput: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    color: colors.text,
    fontSize: fontSize.sm,
    backgroundColor: colors.surface,
  },
  customSubmit: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  customSubmitText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  footerSpacer: {
    flex: 1,
  },
  link: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  skip: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  confirm: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  confirmText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.4,
  },
});

