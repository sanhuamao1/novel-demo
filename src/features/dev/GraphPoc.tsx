import { Fragment, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import { colors, fontSize, radius, spacing } from '../../theme/tokens';

const CANVAS = 320;
const NODE_W = 76;
const NODE_H = 38;

type NodeId = 'A' | 'B' | 'C';
type Point = { x: number; y: number };

const INITIAL_NODES: Record<NodeId, Point> = {
  A: { x: 20, y: 30 },
  B: { x: 200, y: 70 },
  C: { x: 110, y: 220 },
};

const EDGES: [NodeId, NodeId][] = [
  ['A', 'B'],
  ['B', 'C'],
];

const LABELS: Record<NodeId, string> = {
  A: '李长风',
  B: '老刀',
  C: '苏晚',
};

const clampScale = (value: number) => Math.min(2, Math.max(0.5, value));

export function GraphPoc() {
  const [nodes, setNodes] = useState<Record<NodeId, Point>>(INITIAL_NODES);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [picked, setPicked] = useState<string | null>(null);

  const nodeGestures = useMemo(() => {
    const build = (id: NodeId) =>
      Gesture.Exclusive(
        Gesture.Tap().onEnd(() => setPicked(LABELS[id])).runOnJS(true),
        Gesture.Pan()
          .onChange(e =>
            setNodes(prev => ({
              ...prev,
              [id]: { x: prev[id].x + e.changeX, y: prev[id].y + e.changeY },
            })),
          )
          .runOnJS(true),
      );

    return {
      A: build('A'),
      B: build('B'),
      C: build('C'),
    } as Record<NodeId, ReturnType<typeof build>>;
  }, []);

  const canvasGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Pan()
          .onChange(e => setPan(p => ({ x: p.x + e.changeX, y: p.y + e.changeY })))
          .runOnJS(true),
        Gesture.Pinch()
          .onChange(e => setScale(prev => clampScale(prev * e.scaleChange)))
          .runOnJS(true),
      ),
    [],
  );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.hint}>
        拖动节点移动；双指缩放；平移画布；点节点查看回调。3 节点 2 边。
      </Text>

      <View style={styles.canvas}>
        <GestureDetector gesture={canvasGesture}>
          <View style={styles.canvasInner}>
            <View style={{ transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale }] }}>
              <Svg width={CANVAS} height={CANVAS}>
                {EDGES.map(([a, b]) => {
                  const pa = { x: nodes[a].x + NODE_W / 2, y: nodes[a].y + NODE_H / 2 };
                  const pb = { x: nodes[b].x + NODE_W / 2, y: nodes[b].y + NODE_H / 2 };
                  return (
                    <Path
                      key={`${a}-${b}`}
                      d={`M ${pa.x} ${pa.y} L ${pb.x} ${pb.y}`}
                      stroke={colors.accent}
                      strokeWidth={2}
                    />
                  );
                })}
                {(Object.keys(nodes) as NodeId[]).map(id => (
                  <Fragment key={id}>
                    <Rect
                      x={nodes[id].x}
                      y={nodes[id].y}
                      width={NODE_W}
                      height={NODE_H}
                      rx={10}
                      fill={colors.surfaceAlt}
                      stroke={colors.accent}
                      strokeWidth={1.5}
                    />
                    <SvgText
                      x={nodes[id].x + NODE_W / 2}
                      y={nodes[id].y + NODE_H / 2 + 5}
                      fill={colors.text}
                      fontSize={13}
                      textAnchor="middle">
                      {LABELS[id]}
                    </SvgText>
                  </Fragment>
                ))}
              </Svg>

              {(Object.keys(nodes) as NodeId[]).map(id => (
                <GestureDetector key={id} gesture={nodeGestures[id]}>
                  <View style={[styles.nodeHit, { left: nodes[id].x, top: nodes[id].y }]} />
                </GestureDetector>
              ))}
            </View>
          </View>
        </GestureDetector>
      </View>

      <Text style={styles.result}>{picked ? `点中节点：${picked}` : '未点选节点'}</Text>
      <Text style={styles.meta}>
        缩放 {scale.toFixed(2)}x · 平移 ({Math.round(pan.x)}, {Math.round(pan.y)})
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
  },
  hint: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  canvas: {
    marginTop: spacing.md,
    width: CANVAS,
    height: CANVAS,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    alignSelf: 'center',
  },
  canvasInner: {
    flex: 1,
  },
  nodeHit: {
    position: 'absolute',
    width: NODE_W,
    height: NODE_H,
  },
  result: {
    color: colors.accent,
    fontSize: fontSize.sm,
    marginTop: spacing.md,
  },
  meta: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
});
