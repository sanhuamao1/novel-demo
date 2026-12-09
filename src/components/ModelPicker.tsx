import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { modelsOf, providerNameOf } from '../lib/aiProviders';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import type { AiConfigRow } from '../db/types';
import { Popover, type PopoverItem } from './Popover';

type Props = {
  configs: AiConfigRow[];
  configId?: string | null;
  model: string;
  /** Label shown before the model name. */
  label?: string;
  /** Open the menu above the chip (default) or below it. */
  open?: 'up' | 'down';
  onSelect: (configId: string, model: string) => void;
  /** Called instead of opening when no provider is configured. */
  onEmpty?: () => void;
};

type Anchor = { x: number; y: number; w: number; h: number };

/** 「模型」chip with its provider-grouped popover. */
export function ModelPicker({
  configs,
  configId,
  model,
  label = '模型',
  open = 'up',
  onSelect,
  onEmpty,
}: Props) {
  const { width, height } = useWindowDimensions();
  const chipRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  const openPopover = useCallback(() => {
    if (configs.length === 0) {
      onEmpty?.();
      return;
    }
    chipRef.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h }));
  }, [configs.length, onEmpty]);

  const items: PopoverItem[] = useMemo(() => {
    const out: PopoverItem[] = [];
    for (const config of configs) {
      const models = modelsOf(config);
      if (models.length === 0) {
        continue;
      }
      out.push({
        key: `h-${config.id}`,
        label: providerNameOf(config),
        header: true,
        onPress: () => {},
      });
      for (const id of models) {
        out.push({
          key: `${config.id}-${id}`,
          label: id,
          active: configId === config.id && model === id,
          onPress: () => onSelect(config.id, id),
        });
      }
    }
    return out;
  }, [configs, configId, model, onSelect]);

  return (
    <>
      <Pressable ref={chipRef} onPress={openPopover} style={styles.chip}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} numberOfLines={1}>
          {model || '未配置模型'}
        </Text>
      </Pressable>

      <Popover
        visible={anchor !== null}
        items={items}
        onClose={() => setAnchor(null)}
        {...(open === 'up'
          ? { bottom: anchor ? height - anchor.y + 6 : 0 }
          : { top: anchor ? anchor.y + anchor.h + 6 : 0 })}
        right={anchor ? Math.max(spacing.lg, width - (anchor.x + anchor.w)) : spacing.lg}
      />
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    maxWidth: '100%',
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  value: {
    flexShrink: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
});
