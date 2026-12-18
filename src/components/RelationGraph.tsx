import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
} from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Defs, Marker, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { ContainerInfo, LayoutEdge, Pt, Rect as Box } from '../lib/graphLayout';
import {
  bfsLayers,
  computeContainers,
  containmentLayout,
  CONTAINER_HEADER,
  edgePath,
  NODE_HEIGHT,
  NODE_WIDTH,
  ring,
} from '../lib/graphLayout';
import type { RelDir, Relation, RelationConfig } from '../lib/relations';
import { colors, fontSize, radius, spacing } from '../theme/tokens';
import { RelationMenu } from './RelationMenu';

export type GraphNode = { id: string; label: string };

type LayoutKind = 'ring' | 'bfs' | 'containment';

type Props = {
  nodes: GraphNode[];
  relations: Relation[];
  config: RelationConfig;
  persisted: Record<string, Pt>;
  layoutKind: LayoutKind;
  resetNonce: number;
  invalidCount: number;
  onOpenItem: (id: string) => void;
  onCreateRelation: (from: string, to: string, dir: RelDir) => void;
  onDeleteRelation: (relation: Relation) => void;
  onUpdateDesc: (relation: Relation, desc: string) => void;
  onLayoutChange: (layout: Record<string, Pt>) => void;
  onRelayout: () => void;
  onCleanInvalid?: () => void;
  /** Locked = canvas pan/zoom + tap; unlocked = nodes can be dragged. */
  locked: boolean;
  onToggleLock: () => void;
};

type Positions = Record<string, Pt>;

type DragState = {
  fromId: string;
  dir: RelDir;
  to: Pt;
  hoverId: string | null;
};

const CANVAS_PAD = 30;
const ARROW_ID = 'moxia-rel-arrow';
const CONTAINER_FILL = 'rgba(56,189,248,0.06)';
const CONTAINER_STROKE = 'rgba(56,189,248,0.4)';
const HANDLER_SIZE = 26;

const clampScale = (value: number) => Math.min(2, Math.max(0.5, value));

const truncate = (label: string) => (label.length > 8 ? `${label.slice(0, 8)}…` : label);

const DIR_SYMBOL: Record<RelDir, string> = {
  forward: '→',
  both: '—',
  own: '⊃',
};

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

const EdgePathView = memo(function EdgePath({ d, forward }: { d: string; forward: boolean }) {
  return (
    <Path
      d={d}
      fill="none"
      stroke={colors.accent}
      strokeWidth={1.5}
      markerEnd={forward ? `url(#${ARROW_ID})` : undefined}
    />
  );
});

const EdgeLabelView = memo(function EdgeLabel({
  x,
  y,
  desc,
}: {
  x: number;
  y: number;
  desc: string;
}) {
  return (
    <SvgText
      x={x}
      y={y - 4}
      fill={colors.textMuted}
      fontSize={10}
      textAnchor="middle">
      {desc}
    </SvgText>
  );
});

const NodeShapeView = memo(function NodeShape({
  x,
  y,
  label,
  selected,
}: {
  x: number;
  y: number;
  label: string;
  selected: boolean;
}) {
  return (
    <Svg
      width={NODE_WIDTH}
      height={NODE_HEIGHT}
      pointerEvents="none"
      style={[styles.nodeSvg, { left: x, top: y }]}>
      <Rect
        x={0.75}
        y={0.75}
        width={NODE_WIDTH - 1.5}
        height={NODE_HEIGHT - 1.5}
        rx={10}
        fill={colors.surfaceAlt}
        stroke={colors.accent}
        strokeWidth={selected ? 2.5 : 1.5}
      />
      <SvgText
        x={NODE_WIDTH / 2}
        y={NODE_HEIGHT / 2 + 4}
        fill={colors.text}
        fontSize={12}
        textAnchor="middle">
        {truncate(label)}
      </SvgText>
    </Svg>
  );
});

function computeBase(
  nodes: GraphNode[],
  edges: LayoutEdge[],
  persisted: Record<string, Pt>,
  kind: LayoutKind,
  containmentPositions?: Positions,
): Positions {
  const base: Positions =
    kind === 'bfs'
      ? bfsLayers(nodes, edges)
      : kind === 'containment'
        ? containmentPositions ?? containmentLayout(nodes, edges).positions
        : ring(nodes);
  for (const node of nodes) {
    const point = persisted[node.id];
    if (point) {
      base[node.id] = point;
    }
  }
  return normalizePositions(base, nodes);
}

function leafBox(point: Pt | undefined): Box | null {
  if (!point) {
    return null;
  }
  return { x: point.x, y: point.y, w: NODE_WIDTH, h: NODE_HEIGHT };
}

function hitBox(box: Box | null, point: Pt): boolean {
  if (!box) {
    return false;
  }
  return (
    point.x >= box.x &&
    point.x <= box.x + box.w &&
    point.y >= box.y &&
    point.y <= box.y + box.h
  );
}

function makeNodeGesture(
  id: string,
  locked: boolean,
  positionsRef: MutableRefObject<Positions>,
  baseRef: MutableRefObject<Positions>,
  overridesRef: MutableRefObject<Positions>,
  setOverrides: (next: Positions) => void,
  onLayoutChangeRef: MutableRefObject<(layout: Positions) => void>,
  onTapRef: MutableRefObject<(id: string) => void>,
  subtreeOf: (id: string) => string[],
) {
  const tap = Gesture.Tap()
    .onEnd(() => onTapRef.current(id))
    .runOnJS(true);
  if (locked) {
    return tap;
  }
  return Gesture.Exclusive(
    tap,
    Gesture.Pan()
      .onChange(event => {
        const ids = subtreeOf(id);
        const next: Positions = { ...overridesRef.current };
        for (const nodeId of ids) {
          const current =
            overridesRef.current[nodeId] ??
            positionsRef.current[nodeId] ?? { x: 0, y: 0 };
          next[nodeId] = {
            x: current.x + event.changeX,
            y: current.y + event.changeY,
          };
        }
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
  config,
  persisted,
  layoutKind,
  resetNonce,
  invalidCount,
  onOpenItem,
  onCreateRelation,
  onDeleteRelation,
  onUpdateDesc,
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [relationMenuOpen, setRelationMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);

  const canvasRef = useRef<ComponentRef<typeof View>>(null);
  const originRef = useRef<Pt>({ x: 0, y: 0 });

  const idToLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of nodes) {
      map.set(node.id, node.label);
    }
    return map;
  }, [nodes]);

  const resolveEnd = useCallback(
    (id: string): string | undefined => (idToLabel.has(id) ? id : undefined),
    [idToLabel],
  );

  const edges = useMemo<LayoutEdge[]>(() => {
    const out: LayoutEdge[] = [];
    for (const relation of relations) {
      const from = resolveEnd(relation.fromId);
      const to = resolveEnd(relation.toId);
      if (!from || !to || from === to) {
        continue;
      }
      out.push({ from, to, dir: relation.dir });
    }
    return out;
  }, [relations, resolveEnd]);

  const containment = useMemo(
    () => (layoutKind === 'containment' ? containmentLayout(nodes, edges) : null),
    [layoutKind, nodes, edges],
  );

  const base = useMemo<Positions>(
    () => computeBase(nodes, edges, persisted, layoutKind, containment?.positions),
    [nodes, edges, persisted, layoutKind, containment],
  );

  const positions = useMemo<Positions>(
    () => ({ ...base, ...overrides }),
    [base, overrides],
  );

  const parentOf = useMemo(() => containment?.parentOf ?? {}, [containment]);

  const containers = useMemo<ContainerInfo[]>(
    () => (containment ? computeContainers(nodes, parentOf, positions) : []),
    [containment, nodes, parentOf, positions],
  );

  const containerById = useMemo(() => {
    const map = new Map<string, ContainerInfo>();
    for (const container of containers) {
      map.set(container.id, container);
    }
    return map;
  }, [containers]);

  const childrenOf = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const node of nodes) {
      map.set(node.id, []);
    }
    for (const [child, parent] of Object.entries(parentOf)) {
      map.get(parent)?.push(child);
    }
    return map;
  }, [nodes, parentOf]);

  const subtreeOf = useMemo(() => {
    const cache = new Map<string, string[]>();
    const collect = (id: string): string[] => {
      const cached = cache.get(id);
      if (cached) {
        return cached;
      }
      const out = [id];
      for (const child of childrenOf.get(id) ?? []) {
        out.push(...collect(child));
      }
      cache.set(id, out);
      return out;
    };
    return (id: string) => (containment ? collect(id) : [id]);
  }, [childrenOf, containment]);

  const ancestorsOf = useCallback(
    (id: string): Set<string> => {
      const out = new Set<string>();
      let cursor = parentOf[id];
      while (cursor) {
        out.add(cursor);
        cursor = parentOf[cursor];
      }
      return out;
    },
    [parentOf],
  );

  const baseRef = useRef<Positions>(base);
  baseRef.current = base;
  const positionsRef = useRef<Positions>(positions);
  positionsRef.current = positions;
  const overridesRef = useRef<Positions>(overrides);
  const onLayoutChangeRef = useRef(onLayoutChange);
  onLayoutChangeRef.current = onLayoutChange;
  const subtreeRef = useRef(subtreeOf);
  subtreeRef.current = subtreeOf;
  const panRef = useRef(pan);
  panRef.current = pan;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const containersRef = useRef(containers);
  containersRef.current = containers;

  const onTapRef = useRef<(id: string) => void>(() => {});
  onTapRef.current = (id: string) => {
    setRelationMenuOpen(false);
    setPickerOpen(false);
    setSelectedId(current => (current === id ? null : id));
  };

  const overridesRafRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (overridesRafRef.current !== null) {
        cancelAnimationFrame(overridesRafRef.current);
        overridesRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    overridesRef.current = {};
    setOverrides({});
  }, [resetNonce]);

  // Coalesce drag pan events to at most one state update per frame.
  const scheduleOverrides = useCallback((_next: Positions) => {
    if (overridesRafRef.current !== null) {
      return;
    }
    overridesRafRef.current = requestAnimationFrame(() => {
      overridesRafRef.current = null;
      setOverrides({ ...overridesRef.current });
    });
  }, []);

  useEffect(() => {
    setSelectedId(null);
    setRelationMenuOpen(false);
    setPickerOpen(false);
    setDrag(null);
  }, [layoutKind]);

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
        scheduleOverrides,
        onLayoutChangeRef,
        onTapRef,
        subtreeRef.current,
      );
    }
    return map;
  }, [nodeIds, locked, scheduleOverrides]);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const toScreen = useCallback(
    (world: Pt): Pt => ({
      x: world.x * scaleRef.current + panRef.current.x,
      y: world.y * scaleRef.current + panRef.current.y,
    }),
    [],
  );

  const boxWorld = useCallback(
    (id: string): Box | null => {
      const container = containersRef.current.find(item => item.id === id);
      if (container) {
        return container.header;
      }
      return leafBox(positionsRef.current[id]);
    },
    [],
  );

  const hitTest = useCallback((world: Pt): string | null => {
    for (const node of nodesRef.current) {
      const box = leafBox(positionsRef.current[node.id]);
      if (box && hitBox(box, world)) {
        return node.id;
      }
    }
    let best: ContainerInfo | null = null;
    for (const container of containersRef.current) {
      if (hitBox(container.rect, world) && (!best || container.depth > best.depth)) {
        best = container;
      }
    }
    return best ? best.id : null;
  }, []);

  const makeHandlerGesture = useCallback(
    (fromId: string, dir: RelDir) => {
      return Gesture.Pan()
        .onBegin(() => {
          const anchorWorld = (() => {
            const box = boxWorld(fromId);
            if (!box) {
              return null;
            }
            return {
              x: box.x + box.w,
              y: box.y + box.h / 2,
            };
          })();
          const screen = anchorWorld ? toScreen(anchorWorld) : { x: 0, y: 0 };
          setDrag({ fromId, dir, to: screen, hoverId: null });
        })
        .onUpdate(event => {
          const origin = originRef.current;
          const local = {
            x: event.absoluteX - origin.x,
            y: event.absoluteY - origin.y,
          };
          const s = scaleRef.current;
          const p = panRef.current;
          const world = { x: (local.x - p.x) / s, y: (local.y - p.y) / s };
          const hover = hitTest(world);
          setDrag({ fromId, dir, to: local, hoverId: hover && hover !== fromId ? hover : null });
        })
        .onEnd(() => {
          setDrag(current => {
            if (current && current.hoverId && current.hoverId !== current.fromId) {
              onCreateRelation(current.fromId, current.hoverId, current.dir);
            }
            return null;
          });
        })
        .runOnJS(true);
    },
    [boxWorld, hitTest, onCreateRelation, toScreen],
  );

  const handlerGestures = useMemo(() => {
    if (!selectedId) {
      return [] as { dir: RelDir; gesture: ReturnType<typeof makeHandlerGesture> }[];
    }
    const dirs: RelDir[] = [];
    if (config.forward) {
      dirs.push('forward');
    }
    if (config.both) {
      dirs.push('both');
    }
    return dirs.map(dir => ({ dir, gesture: makeHandlerGesture(selectedId, dir) }));
  }, [selectedId, config.forward, config.both, makeHandlerGesture]);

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
    const tapGesture = Gesture.Tap()
      .onEnd(() => {
        setSelectedId(null);
        setRelationMenuOpen(false);
      })
      .runOnJS(true);
    return Gesture.Simultaneous(panGesture, pinchGesture, tapGesture);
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
    for (const container of containers) {
      maxX = Math.max(maxX, container.rect.x + container.rect.w);
      maxY = Math.max(maxY, container.rect.y + container.rect.h);
    }
    return {
      w: Math.max(viewport.w, maxX + CANVAS_PAD + 80),
      h: Math.max(viewport.h, maxY + CANVAS_PAD + 80),
    };
  }, [nodes, positions, containers, viewport]);

  const renderedEdges = useMemo(() => {
    const out: {
      key: string;
      d: string;
      mid: Pt;
      forward: boolean;
      desc: string;
    }[] = [];
    relations.forEach((relation, index) => {
      if (relation.dir === 'own') {
        return;
      }
      const from = resolveEnd(relation.fromId);
      const to = resolveEnd(relation.toId);
      if (!from || !to || from === to) {
        return;
      }
      const containerFrom = containerById.get(from);
      const containerTo = containerById.get(to);
      const a = containerFrom ? containerFrom.header : leafBox(positions[from]);
      const b = containerTo ? containerTo.header : leafBox(positions[to]);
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
  }, [relations, resolveEnd, positions, containerById]);

  const selectedBoxWorld = selectedId ? boxWorld(selectedId) : null;
  const selectedScreen = selectedBoxWorld
    ? {
        x: selectedBoxWorld.x * scale + pan.x,
        y: selectedBoxWorld.y * scale + pan.y,
        w: selectedBoxWorld.w * scale,
        h: selectedBoxWorld.h * scale,
      }
    : null;

  const hoverScreen = useMemo(() => {
    if (!drag?.hoverId) {
      return null;
    }
    const box =
      containers.find(container => container.id === drag.hoverId)?.rect ??
      leafBox(positions[drag.hoverId]);
    if (!box) {
      return null;
    }
    return {
      x: box.x * scale + pan.x,
      y: box.y * scale + pan.y,
      w: box.w * scale,
      h: box.h * scale,
    };
  }, [drag, containers, positions, scale, pan]);

  const childOptions = useMemo(() => {
    if (!selectedId) {
      return [] as GraphNode[];
    }
    const ancestors = ancestorsOf(selectedId);
    return nodes.filter(
      node => node.id !== selectedId && !ancestors.has(node.id),
    );
  }, [nodes, selectedId, ancestorsOf]);

  const selectedLabel = selectedId ? idToLabel.get(selectedId) ?? '' : '';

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
        onLayout={event => {
          const { width: nextW, height: nextH } = event.nativeEvent.layout;
          setViewport(current =>
            current.w === nextW && current.h === nextH
              ? current
              : { w: nextW, h: nextH },
          );
          canvasRef.current?.measureInWindow((x, y) => {
            originRef.current = { x, y };
          });
        }}>
        {nodes.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>还没有可以放进关系图的卡片。</Text>
          </View>
        ) : viewport.w === 0 ? null : (
          <View ref={canvasRef} style={styles.canvasInner} collapsable={false}>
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

                    {containers.map(container => (
                      <Rect
                        key={`container-${container.id}`}
                        x={container.rect.x}
                        y={container.rect.y}
                        width={container.rect.w}
                        height={container.rect.h}
                        rx={12}
                        fill={CONTAINER_FILL}
                        stroke={CONTAINER_STROKE}
                        strokeWidth={1.2}
                      />
                    ))}

                    {containers.map(container => (
                      <SvgText
                        key={`container-label-${container.id}`}
                        x={container.rect.x + 10}
                        y={container.rect.y + CONTAINER_HEADER / 2 + 4}
                        fill={colors.accent}
                        fontSize={12}
                        fontWeight="700">
                        {truncate(idToLabel.get(container.id) ?? '')}
                      </SvgText>
                    ))}

                    {renderedEdges.map(edge => (
                      <EdgePathView key={edge.key} d={edge.d} forward={edge.forward} />
                    ))}

                    {renderedEdges.map(edge =>
                      edge.desc ? (
                        <EdgeLabelView
                          key={`${edge.key}-desc`}
                          x={edge.mid.x}
                          y={edge.mid.y}
                          desc={edge.desc}
                        />
                      ) : null,
                    )}
                  </Svg>

                  {nodes.map(node => {
                    if (containerById.has(node.id)) {
                      return null;
                    }
                    const point = positions[node.id];
                    if (!point) {
                      return null;
                    }
                    return (
                      <NodeShapeView
                        key={`node-svg-${node.id}`}
                        x={point.x}
                        y={point.y}
                        label={node.label}
                        selected={selectedId === node.id}
                      />
                    );
                  })}

                  {containers.map(container => {
                    const gesture = nodeGestures[container.id];
                    if (!gesture) {
                      return null;
                    }
                    return (
                      <GestureDetector key={`container-hit-${container.id}`} gesture={gesture}>
                        <View
                          style={[
                            styles.containerHit,
                            {
                              left: container.rect.x,
                              top: container.rect.y,
                              width: container.rect.w,
                              height: CONTAINER_HEADER,
                            },
                          ]}
                        />
                      </GestureDetector>
                    );
                  })}

                  {nodes.map(node => {
                    if (containerById.has(node.id)) {
                      return null;
                    }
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
                          style={[styles.nodeHit, { left: point.x, top: point.y }]}
                        />
                      </GestureDetector>
                    );
                  })}
                </View>
              </View>
            </GestureDetector>

            <View style={styles.overlay} pointerEvents="box-none">
              {drag ? (
                <Svg
                  width={viewport.w}
                  height={viewport.h}
                  pointerEvents="none"
                  style={StyleSheet.absoluteFill}>
                  <Path
                    d={`M ${(() => {
                      const box = boxWorld(drag.fromId);
                      if (!box) {
                        return '0 0';
                      }
                      const p = {
                        x: box.x + box.w,
                        y: box.y + box.h / 2,
                      };
                      return `${p.x * scale + pan.x} ${p.y * scale + pan.y}`;
                    })()} L ${drag.to.x} ${drag.to.y}`}
                    fill="none"
                    stroke={colors.accent}
                    strokeWidth={2}
                    strokeDasharray="6 5"
                  />
                </Svg>
              ) : null}

              {hoverScreen ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.hoverBox,
                    {
                      left: hoverScreen.x - 3,
                      top: hoverScreen.y - 3,
                      width: hoverScreen.w + 6,
                      height: hoverScreen.h + 6,
                    },
                  ]}
                />
              ) : null}

              {selectedScreen ? (
                <>
                  <View
                    pointerEvents="box-none"
                    style={[
                      styles.topIcons,
                      { left: selectedScreen.x, top: selectedScreen.y - 40 },
                    ]}>
                    <Pressable
                      onPress={() => selectedId && onOpenItem(selectedId)}
                      accessibilityLabel="卡片详情"
                      style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}>
                      <Text style={styles.roundBtnText}>▭</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setRelationMenuOpen(true)}
                      accessibilityLabel="关系详情"
                      style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}>
                      <Text style={styles.roundBtnText}>☰</Text>
                    </Pressable>
                  </View>

                  {config.own ? (
                    <Pressable
                      onPress={() => setPickerOpen(true)}
                      accessibilityLabel="添加子级"
                      style={({ pressed }) => [
                        styles.ownBtn,
                        {
                          left: selectedScreen.x - 32,
                          top: selectedScreen.y + selectedScreen.h / 2 - 13,
                        },
                        pressed && styles.pressed,
                      ]}>
                      <Text style={styles.ownBtnText}>⊃＋</Text>
                    </Pressable>
                  ) : null}

                  {handlerGestures.map(({ dir, gesture }, index) => (
                    <GestureDetector key={`handler-${dir}`} gesture={gesture}>
                      <View
                        style={[
                          styles.handler,
                          {
                            left: selectedScreen.x + selectedScreen.w + 4,
                            top:
                              selectedScreen.y +
                              selectedScreen.h / 2 -
                              (handlerGestures.length * (HANDLER_SIZE + 6)) / 2 +
                              index * (HANDLER_SIZE + 6),
                          },
                        ]}>
                        <Text style={styles.handlerText}>{DIR_SYMBOL[dir]}</Text>
                      </View>
                    </GestureDetector>
                  ))}
                </>
              ) : null}
            </View>
          </View>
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

      <RelationMenu
        visible={relationMenuOpen && selectedId !== null}
        nodeId={selectedId ?? ''}
        nodeLabel={selectedLabel}
        relations={relations}
        descEnabled={config.desc}
        onClose={() => setRelationMenuOpen(false)}
        onDelete={relation => {
          onDeleteRelation(relation);
        }}
        onUpdateDesc={(relation, desc) => {
          onUpdateDesc(relation, desc);
        }}
      />

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>选择子级（归属于此卡片）</Text>
            {childOptions.length === 0 ? (
              <Text style={styles.sheetEmpty}>没有可选的卡片。</Text>
            ) : (
              <ScrollView style={styles.sheetScroll} bounces={false}>
                {childOptions.map(node => (
                  <Pressable
                    key={node.id}
                    onPress={() => {
                      if (selectedId) {
                        onCreateRelation(node.id, selectedId, 'own');
                      }
                      setPickerOpen(false);
                    }}
                    style={({ pressed }) => [styles.sheetItem, pressed && styles.sheetPressed]}>
                    <Text style={styles.sheetItemText} numberOfLines={1}>
                      {node.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>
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
  containerHit: {
    position: 'absolute',
  },
  overlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  },
  hoverBox: {
    position: 'absolute',
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: 'rgba(56,189,248,0.12)',
  },
  topIcons: {
    position: 'absolute',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  roundBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  roundBtnText: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  ownBtn: {
    position: 'absolute',
    minWidth: 34,
    height: 26,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
  },
  ownBtnText: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  handler: {
    position: 'absolute',
    width: HANDLER_SIZE,
    height: HANDLER_SIZE,
    borderRadius: HANDLER_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg,
  },
  handlerText: {
    color: colors.onAccent,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.6,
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
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  sheet: {
    maxHeight: '62%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
  },
  sheetTitle: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
  sheetEmpty: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    textAlign: 'center',
    padding: spacing.lg,
  },
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  sheetItem: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  sheetPressed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  sheetItemText: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '600',
  },
});
