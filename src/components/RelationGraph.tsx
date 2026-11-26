import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, Marker, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { LayoutEdge, Pt, Rect as Box } from '../lib/graphLayout';
import {
  bfsLayers,
  edgePath,
  NODE_HEIGHT,
  NODE_WIDTH,
  ring,
} from '../lib/graphLayout';
import type { Relation } from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';

export type GraphNode = { id: string; label: string };

type Props = {
  nodes: GraphNode[];
  relations: Relation[];
  persisted: Record<string, Pt>;
  layoutKind: 'ring' | 'bfs';
  resetNonce: number;
  invalidCount: number;
  onNodePress: (id: string) => void;
  onLayoutChange: (layout: Record<string, Pt>) => void;
  onRelayout: () => void;
  onCleanInvalid?: () => void;
  /** Locked = canvas pan/zoom only + tap for details; unlocked = drag nodes. */
  locked: boolean;
  onToggleLock: () => void;
};

type Positions = Record<string, Pt>;

const CANVAS_PAD = 30;
const ARROW_ID = 'moxia-rel-arrow';

const clampScale = (value: number) => Math.min(2, Math.max(0.5, value));

const truncate = (label: string) => (label.length > 8 ? `${label.slice(0, 8)}…` : label);

function LockIcon({ locked }: { locked: boolean }) {
  const color = locked ? colors.accent : colors.textMuted;
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Rect
        x="5"
        y="11"
        width="14"
        height="9"
        rx="2"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
      />
      {locked ? (
        <Path
          d="M8 11 V8 a4 4 0 0 1 8 0 V11"
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      ) : (
        <Path
          d="M8 11 V8 a4 4 0 0 1 7.5 -1.8"
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
}

function normalizePositions(map: Positions, nodes: GraphNode[]): Positions {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  for (const node of nodes) {
    const point = map[node.id];
    if (!point) {
      continue;
    }
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return map;
  }
  const dx = minX < CANVAS_PAD ? CANVAS_PAD - minX : 0;
  const dy = minY < CANVAS_PAD ? CANVAS_PAD - minY : 0;
  if (dx === 0 && dy === 0) {
    return map;
  }
  const out: Positions = {};
  for (const node of nodes) {
    const point = map[node.id];
    if (point) {
      out[node.id] = { x: point.x + dx, y: point.y + dy };
    }
  }
  return out;
}

function computeBase(
  nodes: GraphNode[],
  edges: LayoutEdge[],
  persisted: Record<string, Pt>,
  kind: 'ring' | 'bfs',
): Positions {
  const base: Positions =
    kind === 'bfs' ? bfsLayers(nodes, edges) : ring(nodes);
  for (const node of nodes) {
    const point = persisted[node.id];
    if (point) {
      base[node.id] = point;
    }
  }
  return normalizePositions(base, nodes);
}

function nodeBox(point: Pt | undefined): Box | null {
  if (!point) {
    return null;
  }
  return { x: point.x, y: point.y, w: NODE_WIDTH, h: NODE_HEIGHT };
}

function makeNodeGesture(
  id: string,
  locked: boolean,
  positionsRef: MutableRefObject<Positions>,
  baseRef: MutableRefObject<Positions>,
  overridesRef: MutableRefObject<Positions>,
  setOverrides: (next: Positions) => void,
  onLayoutChangeRef: MutableRefObject<(layout: Positions) => void>,
  onNodePressRef: MutableRefObject<(id: string) => void>,
) {
  const tap = Gesture.Tap()
    .onEnd(() => onNodePressRef.current(id))
    .runOnJS(true);
  if (locked) {
    return tap;
  }
  return Gesture.Exclusive(
    tap,
    Gesture.Pan()
      .onChange(event => {
        const current =
          overridesRef.current[id] ?? positionsRef.current[id] ?? { x: 0, y: 0 };
        const next: Positions = {
          ...overridesRef.current,
          [id]: { x: current.x + event.changeX, y: current.y + event.changeY },
        };
        overridesRef.current = next;
        setOverrides(next);
      })
      .onEnd(() => {
        onLayoutChangeRef.current({ ...baseRef.current, ...overridesRef.current });
      })
      .runOnJS(true),
  );
}

export function RelationGraph({
  nodes,
  relations,
  persisted,
  layoutKind,
  resetNonce,
  invalidCount,
  onNodePress,
  onLayoutChange,
  onRelayout,
  onCleanInvalid,
  locked,
  onToggleLock,
}: Props) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState<Pt>({ x: 0, y: 0 });
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [overrides, setOverrides] = useState<Positions>({});

  const titleToId = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of nodes) {
      map.set(node.label, node.id);
    }
    return map;
  }, [nodes]);

  const edges = useMemo<LayoutEdge[]>(() => {
    const out: LayoutEdge[] = [];
    for (const relation of relations) {
      const from = titleToId.get(relation.from);
      const to = titleToId.get(relation.to);
      if (!from || !to || from === to) {
        continue;
      }
      out.push({ from, to, dir: relation.dir });
    }
    return out;
  }, [relations, titleToId]);

  const base = useMemo(
    () => computeBase(nodes, edges, persisted, layoutKind),
    [nodes, edges, persisted, layoutKind],
  );

  const positions = useMemo<Positions>(
    () => ({ ...base, ...overrides }),
    [base, overrides],
  );

  const baseRef = useRef<Positions>(base);
  baseRef.current = base;
  const positionsRef = useRef<Positions>(positions);
  positionsRef.current = positions;
  const overridesRef = useRef<Positions>(overrides);
  const onNodePressRef = useRef(onNodePress);
  onNodePressRef.current = onNodePress;
  const onLayoutChangeRef = useRef(onLayoutChange);
  onLayoutChangeRef.current = onLayoutChange;

  useEffect(() => {
    overridesRef.current = {};
    setOverrides({});
  }, [resetNonce]);

  const nodeIds = useMemo(() => nodes.map(node => node.id), [nodes]);

  const nodeGestures = useMemo(() => {
    const map: Record<string, ReturnType<typeof makeNodeGesture>> = {};
    for (const id of nodeIds) {
      map[id] = makeNodeGesture(
        id,
        locked,
        positionsRef,
        baseRef,
        overridesRef,
        setOverrides,
        onLayoutChangeRef,
        onNodePressRef,
      );
    }
    return map;
  }, [nodeIds, locked]);

  const canvasGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .onChange(event =>
        setPan(current => ({
          x: current.x + event.changeX,
          y: current.y + event.changeY,
        })),
      )
      .runOnJS(true);
    const pinchGesture = Gesture.Pinch()
      .onChange(event =>
        setScale(current => clampScale(current * event.scaleChange)),
      )
      .runOnJS(true);
    return Gesture.Simultaneous(panGesture, pinchGesture);
  }, []);

  const world = useMemo(() => {
    let maxX = 0;
    let maxY = 0;
    for (const node of nodes) {
      const point = positions[node.id];
      if (!point) {
        continue;
      }
      maxX = Math.max(maxX, point.x + NODE_WIDTH);
      maxY = Math.max(maxY, point.y + NODE_HEIGHT);
    }
    return {
      w: Math.max(viewport.w, maxX + CANVAS_PAD),
      h: Math.max(viewport.h, maxY + CANVAS_PAD),
    };
  }, [nodes, positions, viewport]);

  const renderedEdges = useMemo(() => {
    const out: {
      key: string;
      d: string;
      mid: Pt;
      forward: boolean;
      desc: string;
    }[] = [];
    relations.forEach((relation, index) => {
      const from = titleToId.get(relation.from);
      const to = titleToId.get(relation.to);
      if (!from || !to || from === to) {
        return;
      }
      const a = nodeBox(positions[from]);
      const b = nodeBox(positions[to]);
      if (!a || !b) {
        return;
      }
      const path = edgePath(a, b, relation.dir);
      out.push({
        key: `edge-${index}`,
        d: path.d,
        mid: path.mid,
        forward: relation.dir === 'forward',
        desc: relation.desc,
      });
    });
    return out;
  }, [relations, titleToId, positions]);

  return (
    <View style={styles.container}>
      {invalidCount > 0 ? (
        <Pressable
          onPress={onCleanInvalid}
          style={({ pressed }) => [styles.banner, pressed && styles.bannerPressed]}>
          <Text style={styles.bannerText}>
            ⚠ {invalidCount} 条关系指向不存在的卡片 · 点此清理
          </Text>
        </Pressable>
      ) : null}

      <View
        style={styles.canvasWrap}
        onLayout={event =>
          setViewport({
            w: event.nativeEvent.layout.width,
            h: event.nativeEvent.layout.height,
          })
        }>
        {nodes.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>还没有可以放进关系图的卡片。</Text>
          </View>
        ) : viewport.w === 0 ? null : (
          <GestureDetector gesture={canvasGesture}>
            <View style={styles.canvasInner}>
              <View
                style={[
                  styles.world,
                  {
                    width: world.w,
                    height: world.h,
                    transform: [
                      { translateX: pan.x },
                      { translateY: pan.y },
                      { scale },
                    ],
                  },
                ]}>
                <Svg width={world.w} height={world.h} pointerEvents="none">
                  <Defs>
                    <Marker
                      id={ARROW_ID}
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto">
                      <Path d="M 0 0 L 10 5 L 0 10 z" fill={colors.accent} />
                    </Marker>
                  </Defs>

                  {renderedEdges.map(edge => (
                    <Path
                      key={edge.key}
                      d={edge.d}
                      fill="none"
                      stroke={colors.accent}
                      strokeWidth={1.5}
                      markerEnd={edge.forward ? `url(#${ARROW_ID})` : undefined}
                    />
                  ))}

                  {renderedEdges.map(edge =>
                    edge.desc ? (
                      <SvgText
                        key={`${edge.key}-desc`}
                        x={edge.mid.x}
                        y={edge.mid.y - 4}
                        fill={colors.textMuted}
                        fontSize={10}
                        textAnchor="middle">
                        {edge.desc}
                      </SvgText>
                    ) : null,
                  )}
                </Svg>

                {nodes.map(node => {
                  const point = positions[node.id];
                  if (!point) {
                    return null;
                  }
                  return (
                    <Svg
                      key={`node-svg-${node.id}`}
                      width={NODE_WIDTH}
                      height={NODE_HEIGHT}
                      pointerEvents="none"
                      style={[styles.nodeSvg, { left: point.x, top: point.y }]}>
                      <Rect
                        x={0.75}
                        y={0.75}
                        width={NODE_WIDTH - 1.5}
                        height={NODE_HEIGHT - 1.5}
                        rx={10}
                        fill={colors.surfaceAlt}
                        stroke={colors.accent}
                        strokeWidth={1.5}
                      />
                      <SvgText
                        x={NODE_WIDTH / 2}
                        y={NODE_HEIGHT / 2 + 4}
                        fill={colors.text}
                        fontSize={12}
                        textAnchor="middle">
                        {truncate(node.label)}
                      </SvgText>
                    </Svg>
                  );
                })}

                {nodes.map(node => {
                  const point = positions[node.id];
                  if (!point) {
                    return null;
                  }
                  const gesture = nodeGestures[node.id];
                  if (!gesture) {
                    return null;
                  }
                  return (
                    <GestureDetector key={`node-hit-${node.id}`} gesture={gesture}>
                      <View
                        style={[
                          styles.nodeHit,
                          { left: point.x, top: point.y },
                        ]}
                      />
                    </GestureDetector>
                  );
                })}
              </View>
            </View>
          </GestureDetector>
        )}
      </View>

      <View style={styles.footer}>
        <Pressable
          onPress={onToggleLock}
          hitSlop={8}
          accessibilityLabel={locked ? '画布已锁定，点击解锁拖动节点' : '画布未锁定，点击锁定'}
          style={({ pressed }) => [
            styles.iconTool,
            locked && styles.iconToolActive,
            pressed && styles.toolPressed,
          ]}>
          <LockIcon locked={locked} />
        </Pressable>
        <Pressable
          onPress={onRelayout}
          style={({ pressed }) => [styles.tool, pressed && styles.toolPressed]}>
          <Text style={styles.toolText}>重新布局</Text>
        </Pressable>
        <Text style={styles.meta} numberOfLines={1}>
          {nodes.length} 节点 · {renderedEdges.length} 边 · {scale.toFixed(2)}x
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  banner: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(248,113,113,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.danger,
  },
  bannerPressed: {
    opacity: 0.7,
  },
  bannerText: {
    color: colors.danger,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  canvasWrap: {
    flex: 1,
    marginTop: spacing.sm,
    overflow: 'hidden',
    backgroundColor: colors.bg,
  },
  canvasInner: {
    flex: 1,
  },
  world: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  nodeSvg: {
    position: 'absolute',
  },
  nodeHit: {
    position: 'absolute',
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  iconTool: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  iconToolActive: {
    backgroundColor: 'rgba(56,189,248,0.18)',
  },
  tool: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  toolPressed: {
    opacity: 0.7,
  },
  toolText: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  meta: {
    flex: 1,
    textAlign: 'right',
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
});
