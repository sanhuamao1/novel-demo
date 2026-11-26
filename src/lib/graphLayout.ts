import type { RelDir } from './relations';

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type LayoutNode = { id: string; label: string };
export type LayoutEdge = { from: string; to: string; dir: RelDir };

export const NODE_WIDTH = 96;
export const NODE_HEIGHT = 40;
export const NODE_GAP = 28;

export type RingOptions = {
  center?: Pt;
  radius?: number;
  nodeW?: number;
  nodeH?: number;
};

export function ring(
  nodes: LayoutNode[],
  opts: RingOptions = {},
): Record<string, Pt> {
  const w = opts.nodeW ?? NODE_WIDTH;
  const h = opts.nodeH ?? NODE_HEIGHT;
  const count = nodes.length;
  if (count === 0) {
    return {};
  }
  const center = opts.center ?? { x: 240, y: 240 };
  if (count === 1) {
    return { [nodes[0].id]: { x: center.x - w / 2, y: center.y - h / 2 } };
  }
  const span = w + NODE_GAP * 2;
  const radius = opts.radius ?? Math.max(110, (count * span) / (2 * Math.PI));
  const out: Record<string, Pt> = {};
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    out[nodes[i].id] = {
      x: center.x + radius * Math.cos(angle) - w / 2,
      y: center.y + radius * Math.sin(angle) - h / 2,
    };
  }
  return out;
}

export type LayersOptions = {
  nodeW?: number;
  nodeH?: number;
  gapX?: number;
  gapY?: number;
};

export function bfsLayers(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  opts: LayersOptions = {},
): Record<string, Pt> {
  const w = opts.nodeW ?? NODE_WIDTH;
  const h = opts.nodeH ?? NODE_HEIGHT;
  const stepX = w + (opts.gapX ?? NODE_GAP * 2);
  const stepY = h + (opts.gapY ?? NODE_GAP * 3);
  const ids = nodes.map(node => node.id);
  if (ids.length === 0) {
    return {};
  }

  const idSet = new Set(ids);
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  const participates = new Set<string>();
  for (const id of ids) {
    adjacency.set(id, []);
    indegree.set(id, 0);
  }
  for (const edge of edges) {
    if (edge.dir !== 'forward') {
      continue;
    }
    if (!idSet.has(edge.from) || !idSet.has(edge.to) || edge.from === edge.to) {
      continue;
    }
    adjacency.get(edge.from)?.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
    participates.add(edge.from);
    participates.add(edge.to);
  }

  const workIndegree = new Map(indegree);
  const assigned = new Set<string>();
  const layers: string[][] = [];
  let frontier = ids.filter(
    id => participates.has(id) && (workIndegree.get(id) ?? 0) === 0,
  );

  while (frontier.length > 0) {
    const layer = frontier;
    layers.push(layer);
    for (const id of layer) {
      assigned.add(id);
    }
    const next = new Set<string>();
    for (const id of layer) {
      for (const target of adjacency.get(id) ?? []) {
        const remaining = (workIndegree.get(target) ?? 0) - 1;
        workIndegree.set(target, remaining);
        if (remaining === 0 && !assigned.has(target) && participates.has(target)) {
          next.add(target);
        }
      }
    }
    frontier = ids.filter(id => next.has(id));
  }

  const rest = ids.filter(id => !assigned.has(id));
  if (rest.length > 0) {
    layers.push(rest);
  }

  const widest = layers.reduce((max, layer) => Math.max(max, layer.length), 0);
  const out: Record<string, Pt> = {};
  layers.forEach((layer, layerIndex) => {
    const offset = ((widest - layer.length) * stepX) / 2;
    layer.forEach((id, index) => {
      out[id] = { x: offset + index * stepX, y: layerIndex * stepY };
    });
  });
  return out;
}

function centerOf(rect: Rect): Pt {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function boundaryPoint(from: Pt, to: Pt, rect: Rect): Pt {
  const center = centerOf(rect);
  const dx = to.x - center.x;
  const dy = to.y - center.y;
  if (dx === 0 && dy === 0) {
    return center;
  }
  const scaleX = dx === 0 ? Number.POSITIVE_INFINITY : rect.w / 2 / Math.abs(dx);
  const scaleY = dy === 0 ? Number.POSITIVE_INFINITY : rect.h / 2 / Math.abs(dy);
  const scale = Math.min(scaleX, scaleY);
  return { x: center.x + dx * scale, y: center.y + dy * scale };
}

export function edgePath(
  a: Rect,
  b: Rect,
  _dir: RelDir,
): { d: string; mid: Pt } {
  const centerA = centerOf(a);
  const centerB = centerOf(b);
  const start = boundaryPoint(centerA, centerB, a);
  const end = boundaryPoint(centerB, centerA, b);
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  return { d: `M ${start.x} ${start.y} L ${end.x} ${end.y}`, mid };
}

export function parseGraphLayout(json: string | null | undefined): Record<string, Pt> {
  if (!json) {
    return {};
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return {};
  }
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const source = raw as Record<string, unknown>;
  const out: Record<string, Pt> = {};
  for (const key of Object.keys(source)) {
    const value = source[key];
    if (!value || typeof value !== 'object') {
      continue;
    }
    const point = value as { x?: unknown; y?: unknown };
    if (typeof point.x === 'number' && typeof point.y === 'number') {
      out[key] = { x: point.x, y: point.y };
    }
  }
  return out;
}
