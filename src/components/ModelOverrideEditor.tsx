import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { ActionSheet, type ActionSheetItem } from './ActionSheet';
import type { AiConfigRow } from '../db/types';
import {
  REASONING_EFFORTS,
  getProvider,
  inferProviderByBaseUrl,
  parseExtra,
  parseModels,
  type ReasoningEffort,
} from '../lib/aiProviders';
import type { SceneModelJson } from '../lib/sceneModel';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

type Props = {
  configs: AiConfigRow[];
  value: SceneModelJson;
  onChange: (next: SceneModelJson) => void;
};

const DEFAULT_TEMPERATURE = 0.8;
const DEFAULT_TOP_P = 0.9;

function providerNameOf(config: AiConfigRow): string {
  return (
    config.name.trim() ||
    getProvider(
      parseExtra(config.extra_json).provider ?? inferProviderByBaseUrl(config.base_url),
    ).name
  );
}

function modelsOf(config: AiConfigRow): string[] {
  const models = parseModels(config.models_json);
  return models.length > 0 ? models : config.model ? [config.model] : [];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

type SliderRowProps = {
  enabled: boolean;
  label: string;
  hint: string;
  value: number;
  minimumValue: number;
  maximumValue: number;
  step: number;
  format: (v: number) => string;
  onToggle: (on: boolean) => void;
  onCommit: (v: number) => void;
};

/** A titled slider with an override switch; commits on release, not per tick. */
function SliderRow({
  enabled,
  label,
  hint,
  value,
  minimumValue,
  maximumValue,
  step,
  format,
  onToggle,
  onCommit,
}: SliderRowProps) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);

  return (
    <>
      <View style={styles.paramHeader}>
        <Text style={styles.label}>{label}</Text>
        <Switch
          value={enabled}
          onValueChange={onToggle}
          trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
          thumbColor={colors.text}
        />
      </View>
      <Text style={styles.hint}>{hint}</Text>
      <Slider
        style={styles.slider}
        minimumValue={minimumValue}
        maximumValue={maximumValue}
        step={step}
        disabled={!enabled}
        value={value}
        onValueChange={setLocal}
        onSlidingComplete={v => {
          setLocal(v);
          onCommit(v);
        }}
        minimumTrackTintColor={enabled ? colors.accent : colors.surfaceAlt}
        maximumTrackTintColor={colors.surfaceAlt}
        thumbTintColor={enabled ? colors.accent : colors.textMuted}
      />
      <View style={styles.sliderMeta}>
        <Text style={styles.sliderMetaText}>{format(minimumValue)}</Text>
        <Text style={styles.sliderValue}>
          {enabled ? format(local) : '沿用默认'}
        </Text>
        <Text style={styles.sliderMetaText}>{format(maximumValue)}</Text>
      </View>
    </>
  );
}

/**
 * Shared model + advanced-parameter editor for capabilities and presets. Writes
 * into a `SceneModelJson`: `configId` / `model` plus optional `temperature`,
 * `top_p`, `thinking` + `reasoning_effort` overrides. Each advanced param has an
 * override switch; when off the key is removed so the provider default applies.
 */
export function ModelOverrideEditor({ configs, value, onChange }: Props) {
  const [modelSheet, setModelSheet] = useState(false);

  const selectedConfig = useMemo(
    () => configs.find(config => config.id === value.configId) ?? null,
    [configs, value.configId],
  );

  const supportsThinking = useMemo(() => {
    if (!selectedConfig) {
      return false;
    }
    const provider =
      parseExtra(selectedConfig.extra_json).provider ??
      inferProviderByBaseUrl(selectedConfig.base_url);
    return getProvider(provider).supportsThinking;
  }, [selectedConfig]);

  const modelLabel = useMemo(() => {
    if (!value.configId || !value.model) {
      return '沿用默认';
    }
    const config = configs.find(item => item.id === value.configId);
    return config ? `${providerNameOf(config)} · ${value.model}` : value.model;
  }, [value.configId, value.model, configs]);

  const modelItems: ActionSheetItem[] = useMemo(() => {
    const items: ActionSheetItem[] = [
      {
        label: '沿用默认',
        onPress: () => {
          const next = { ...value };
          delete next.configId;
          delete next.model;
          onChange(next);
        },
      },
    ];
    for (const config of configs) {
      const provider = providerNameOf(config);
      for (const id of modelsOf(config)) {
        items.push({
          label: `${provider} · ${id}`,
          onPress: () => onChange({ ...value, configId: config.id, model: id }),
        });
      }
    }
    return items;
  }, [configs, value, onChange]);

  const setTemperature = (on: boolean, v?: number) => {
    const next = { ...value };
    if (on) {
      next.temperature = v ?? value.temperature ?? DEFAULT_TEMPERATURE;
    } else {
      delete next.temperature;
    }
    onChange(next);
  };

  const setTopP = (on: boolean, v?: number) => {
    const next = { ...value };
    if (on) {
      next.top_p = v ?? value.top_p ?? DEFAULT_TOP_P;
    } else {
      delete next.top_p;
    }
    onChange(next);
  };

  const setThinking = (on: boolean) => {
    const next = { ...value };
    if (on) {
      next.thinking = { type: 'enabled' };
      next.reasoning_effort = value.reasoning_effort ?? 'high';
    } else {
      delete next.thinking;
      delete next.reasoning_effort;
    }
    onChange(next);
  };

  const setThinkingEnabled = (enabled: boolean) => {
    const next = { ...value };
    next.thinking = { type: enabled ? 'enabled' : 'disabled' };
    if (enabled) {
      next.reasoning_effort = value.reasoning_effort ?? 'high';
    } else {
      delete next.reasoning_effort;
    }
    onChange(next);
  };

  const setEffort = (effort: ReasoningEffort) => {
    onChange({ ...value, reasoning_effort: effort });
  };

  const tempOn = value.temperature !== undefined;
  const topPOn = value.top_p !== undefined;
  const thinkingOn = value.thinking !== undefined;
  const thinkingEnabled = value.thinking?.type === 'enabled';

  return (
    <View>
      <Text style={styles.label}>模型</Text>
      <Pressable onPress={() => setModelSheet(true)} style={styles.pickerRow}>
        <Text style={styles.pickerValue}>{modelLabel}</Text>
        <Text style={styles.pickerChevron}>▾</Text>
      </Pressable>

      <SliderRow
        enabled={tempOn}
        label="温度"
        hint="越低越稳定、保守；越高越发散、有创意。"
        value={value.temperature ?? DEFAULT_TEMPERATURE}
        minimumValue={0}
        maximumValue={2}
        step={0.1}
        format={v => round1(v).toFixed(1)}
        onToggle={on => setTemperature(on)}
        onCommit={v => setTemperature(true, round1(v))}
      />

      <SliderRow
        enabled={topPOn}
        label="top_p"
        hint="只从累计概率前 p 的候选里取样；越低越保守，越高越多样。"
        value={value.top_p ?? DEFAULT_TOP_P}
        minimumValue={0}
        maximumValue={1}
        step={0.05}
        format={v => round2(v).toFixed(2)}
        onToggle={on => setTopP(on)}
        onCommit={v => setTopP(true, round2(v))}
      />

      {supportsThinking ? (
        <>
          <View style={styles.paramHeader}>
            <Text style={styles.label}>思考</Text>
            <Switch
              value={thinkingOn}
              onValueChange={setThinking}
              trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
              thumbColor={colors.text}
            />
          </View>
          <Text style={styles.hint}>开启后在回复前进行推理；关闭则直接作答。</Text>
          {thinkingOn ? (
            <>
              <View style={styles.defaultRow}>
                <Text style={styles.subLabel}>思考模式</Text>
                <Switch
                  value={thinkingEnabled}
                  onValueChange={setThinkingEnabled}
                  trackColor={{ false: colors.surfaceAlt, true: colors.accent }}
                  thumbColor={colors.text}
                />
              </View>
              {thinkingEnabled ? (
                <>
                  <Text style={styles.subLabel}>思考强度</Text>
                  <View style={styles.segment}>
                    {REASONING_EFFORTS.map(effort => {
                      const active = value.reasoning_effort === effort;
                      return (
                        <Pressable
                          key={effort}
                          onPress={() => setEffort(effort)}
                          style={[styles.segmentItem, active && styles.segmentItemActive]}>
                          <Text
                            style={[styles.segmentText, active && styles.segmentTextActive]}>
                            {effort}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      <ActionSheet
        visible={modelSheet}
        items={modelItems}
        onClose={() => setModelSheet(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  subLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pickerValue: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
  pickerChevron: {
    color: colors.textMuted,
    fontSize: fontSize.md,
  },
  paramHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginBottom: spacing.xs,
  },
  slider: {
    width: '100%',
    height: 36,
  },
  sliderMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -spacing.xs,
  },
  sliderMetaText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  sliderValue: {
    color: colors.accent,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  defaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: 2,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    borderRadius: radius.sm,
  },
  segmentItemActive: {
    backgroundColor: colors.accent,
  },
  segmentText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: colors.onAccent,
  },
});
