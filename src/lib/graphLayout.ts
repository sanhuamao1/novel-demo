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

export const CONTAINER_PAD = 14;
export const CONTAINER_HEADER = 30;
export const CONTAINER_GAP = 20;
const MIN_CONTENT_WIDTH = NODE_WIDTH * 2 + 16;

export type Ownership = {
  /** child id -> parent id (single parent per child). */
  parentOf: Map<string, string>;
  /** parent id -> child ids, in edge order. */
  childrenOf: Map<string, string[]>;
};

/**
 * Builds the ownership tree from `own` edges. Each node has at most one parent
 * (the first valid edge wins); edges that would create a cycle or point at an
 * unknown/self node are ignored.
 */
export function walkOwnership(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
): Ownership {
  const ids = new Set(nodes.map(node => node.id));
  const parentOf = new Map<string, string>();
  for (const edge of edges) {
    if (edge.dir !== 'own') {
      continue;
    }
    if (edge.from === edge.to) {
      continue;
    }
    if (!ids.has(edge.from) || !ids.has(edge.to)) {
      continue;
    }
    if (parentOf.has(edge.from)) {
      continue;
    }
    let cursor: string | undefined = edge.to;
    let cyclic = false;
    while (cursor) {
      if (cursor === edge.from) {
        cyclic = true;
        break;
      }
      cursor = parentOf.get(cursor);
    }
    if (cyclic) {
      continue;
    }
    parentOf.set(edge.from, edge.to);
  }

  const childrenOf = new Map<string, string[]>();
  for (const node of nodes) {
    childrenOf.set(node.id, []);
  }
  for (const [child, parent] of parentOf) {
    childrenOf.get(parent)?.push(child);
  }
  return { parentOf, childrenOf };
}

type Size = { w: number; h: number };
type RowPlan = {
  rows: { indices: number[]; w: number; h: number }[];
  contentW: number;
  contentH: number;
};

function planRows(sizes: Size[]): RowPlan {
  const count = sizes.length;
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows: RowPlan['rows'] = [];
  for (let i = 0; i < count; i += cols) {
    const indices: number[] = [];
    let w = 0;
    let h = 0;
    for (let j = i; j < Math.min(i + cols, count); j++) {
      indices.push(j);
      w += sizes[j].w;
      h = Math.max(h, sizes[j].h);
    }
    w += CONTAINER_GAP * (indices.length - 1);
    rows.push({ indices, w, h });
  }
  const contentW = Math.max(MIN_CONTENT_WIDTH, ...rows.map(row => row.w));
  const contentH =
    rows.reduce((sum, row) => sum + row.h, 0) + CONTAINER_GAP * (rows.length - 1);
  return { rows, contentW, contentH };
}

export type ContainmentLayout = {
  /** Top-left of every leaf/container box. */
  positions: Record<string, Pt>;
  parentOf: Record<string, string>;
};

/**
 * Lays out an ownership forest. Containers are sized by their descendants and
 * children are arranged in a grid inside each container. The returned
 * `positions` are the base anchors the graph renders (containers included).
 */
export function containmentLayout(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
): ContainmentLayout {
  const { parentOf, childrenOf } = walkOwnership(nodes, edges);
  const positions: Record<string, Pt> = {};
  const sizeMemo = new Map<string, Size>();

  function measure(id: string): Size {
    const memo = sizeMemo.get(id);
    if (memo) {
      return memo;
    }
    const kids = childrenOf.get(id) ?? [];
    let size: Size;
    if (kids.length === 0) {
      size = { w: NODE_WIDTH, h: NODE_HEIGHT };
    } else {
      const plan = planRows(kids.map(measure));
      size = {
        w: plan.contentW + CONTAINER_PAD * 2,
        h: CONTAINER_HEADER + plan.contentH + CONTAINER_PAD * 2,
      };
    }
    sizeMemo.set(id, size);
    return size;
  }

  function place(id: string, x: number, y: number) {
    const kids = childrenOf.get(id) ?? [];
    positions[id] = { x, y };
    if (kids.length === 0) {
      return;
    }
    const sizes = kids.map(measure);
    const plan = planRows(sizes);
    const contentX = x + CONTAINER_PAD;
    let cursorY = y + CONTAINER_HEADER + CONTAINER_PAD;
    for (const row of plan.rows) {
      let cursorX = contentX + (plan.contentW - row.w) / 2;
      for (const index of row.indices) {
        place(kids[index], cursorX, cursorY);
        cursorX += sizes[index].w + CONTAINER_GAP;
      }
      cursorY += row.h + CONTAINER_GAP;
    }
  }

  const roots = nodes.map(node => node.id).filter(id => !parentOf.has(id));
  const rootSizes = roots.map(measure);
  const rootPlan = planRows(rootSizes);
  let y = CONTAINER_GAP;
  for (const row of rootPlan.rows) {
    let x = CONTAINER_GAP;
    for (const index of row.indices) {
      place(roots[index], x, y);
      x += rootSizes[index].w + CONTAINER_GAP;
    }
    y += row.h + CONTAINER_GAP;
  }

  const parentRecord: Record<string, string> = {};
  for (const [child, parent] of parentOf) {
    parentRecord[child] = parent;
  }
  return { positions, parentOf: parentRecord };
}

export type ContainerInfo = {
  id: string;
  depth: number;
  rect: Rect;
  header: Rect;
};

/**
 * Derives container boxes from the current (possibly dragged) leaf positions.
 * Outer containers are returned first so they can be painted underneath nested
 * ones. A node with at least one child is a container; its box wraps all of its
 * leaf descendants.
 */
export function computeContainers(
  nodes: LayoutNode[],
  parentOf: Record<string, string>,
  positions: Record<string, Pt>,
): ContainerInfo[] {
  const childrenOf = new Map<string, string[]>();
  for (const node of nodes) {
    childrenOf.set(node.id, []);
  }
  for (const [child, parent] of Object.entries(parentOf)) {
    childrenOf.get(parent)?.push(child);
  }

  const depthOf = (id: string): number => {
    let depth = 0;
    let cursor = parentOf[id];
    while (cursor) {
      depth++;
      cursor = parentOf[cursor];
    }
    return depth;
  };

  const out: ContainerInfo[] = [];
  for (const node of nodes) {
    const kids = childrenOf.get(node.id) ?? [];
    if (kids.length === 0) {
      continue;
    }
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    const stack = [node.id];
    while (stack.length > 0) {
      const id = stack.pop() as string;
      const children = childrenOf.get(id) ?? [];
      if (children.length === 0) {
        const point = positions[id];
        if (point) {
          minX = Math.min(minX, point.x);
          minY = Math.min(minY, point.y);
          maxX = Math.max(maxX, point.x + NODE_WIDTH);
          maxY = Math.max(maxY, point.y + NODE_HEIGHT);
        }
      } else {
        for (const child of children) {
          stack.push(child);
        }
      }
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
      continue;
    }
    const rect: Rect = {
      x: minX - CONTAINER_PAD,
      y: minY - CONTAINER_HEADER - CONTAINER_PAD,
      w: maxX - minX + CONTAINER_PAD * 2,
      h: maxY - minY + CONTAINER_HEADER + CONTAINER_PAD * 2,
    };
    out.push({
      id: node.id,
      depth: depthOf(node.id),
      rect,
      header: { x: rect.x, y: rect.y, w: rect.w, h: CONTAINER_HEADER },
    });
  }
  out.sort((a, b) => a.depth - b.depth);
  return out;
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
