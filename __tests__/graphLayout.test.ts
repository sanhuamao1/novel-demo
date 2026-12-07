/**
 * @format
 */

import {
  bfsLayers,
  computeContainers,
  containmentLayout,
  edgePath,
  NODE_HEIGHT,
  NODE_WIDTH,
  parseGraphLayout,
  ring,
  type LayoutNode,
  type Rect,
} from '../src/lib/graphLayout';

const makeNodes = (ids: string[]): LayoutNode[] => ids.map(id => ({ id, label: id }));

function onBoundary(x: number, y: number, rect: Rect): boolean {
  const eps = 1e-6;
  const inside =
    x >= rect.x - eps &&
    x <= rect.x + rect.w + eps &&
    y >= rect.y - eps &&
    y <= rect.y + rect.h + eps;
  const edge =
    Math.abs(x - rect.x) < eps ||
    Math.abs(x - (rect.x + rect.w)) < eps ||
    Math.abs(y - rect.y) < eps ||
    Math.abs(y - (rect.y + rect.h)) < eps;
  return inside && edge;
}

describe('ring', () => {
  it('handles empty and single-node graphs', () => {
    expect(ring([])).toEqual({});
    const single = ring(makeNodes(['a']));
    expect(single.a).toEqual({
      x: 240 - NODE_WIDTH / 2,
      y: 240 - NODE_HEIGHT / 2,
    });
  });

  it('spreads nodes without overlapping', () => {
    const layout = ring(makeNodes(['a', 'b', 'c', 'd', 'e', 'f', 'g']));
    const points = Object.values(layout);
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const overlap =
          Math.abs(points[i].x - points[j].x) < NODE_WIDTH &&
          Math.abs(points[i].y - points[j].y) < NODE_HEIGHT;
        expect(overlap).toBe(false);
      }
    }
  });

  it('honours a custom center', () => {
    const layout = ring(makeNodes(['a', 'b']), { center: { x: 0, y: 0 } });
    const points = Object.values(layout);
    const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    expect(cx).toBeCloseTo(-NODE_WIDTH / 2);
    expect(cy).toBeCloseTo(-NODE_HEIGHT / 2);
  });
});

describe('bfsLayers', () => {
  it('lays a forward chain out by layer and puts islands last', () => {
    const layout = bfsLayers(makeNodes(['A', 'B', 'C', 'D']), [
      { from: 'A', to: 'B', dir: 'forward' },
      { from: 'B', to: 'C', dir: 'forward' },
    ]);

    expect(layout.B.y).toBeGreaterThan(layout.A.y);
    expect(layout.C.y).toBeGreaterThan(layout.B.y);
    expect(layout.D.y).toBeGreaterThan(layout.C.y);
    expect(layout.A.x).toBe(layout.B.x);
  });

  it('ignores both-direction edges when layering', () => {
    const layout = bfsLayers(makeNodes(['A', 'B']), [
      { from: 'A', to: 'B', dir: 'both' },
    ]);
    expect(layout.A.y).toBe(layout.B.y);
  });

  it('handles an empty graph', () => {
    expect(bfsLayers([], [])).toEqual({});
  });
});

describe('edgePath', () => {
  const a: Rect = { x: 0, y: 0, w: NODE_WIDTH, h: NODE_HEIGHT };
  const b: Rect = { x: 200, y: 200, w: NODE_WIDTH, h: NODE_HEIGHT };

  it('starts and ends on the rectangle boundaries', () => {
    const { d, mid } = edgePath(a, b, 'forward');
    const match = /^M (-?[\d.]+) (-?[\d.]+) L (-?[\d.]+) (-?[\d.]+)$/.exec(d);
    expect(match).not.toBeNull();
    const [sx, sy, ex, ey] = match!.slice(1).map(Number);

    expect(onBoundary(sx, sy, a)).toBe(true);
    expect(onBoundary(ex, ey, b)).toBe(true);
    expect(Number.isFinite(mid.x)).toBe(true);
    expect(Number.isFinite(mid.y)).toBe(true);
  });

  it('does not crash for a degenerate same-center edge', () => {
    const { d, mid } = edgePath(a, { ...a }, 'both');
    expect(d).toContain('M');
    expect(Number.isFinite(mid.x)).toBe(true);
    expect(Number.isFinite(mid.y)).toBe(true);
  });
});

describe('containmentLayout', () => {
  it('places children inside their parent container', () => {
    const nodes = makeNodes(['P', 'A', 'B']);
    const { positions, parentOf } = containmentLayout(nodes, [
      { from: 'A', to: 'P', dir: 'own' },
      { from: 'B', to: 'P', dir: 'own' },
    ]);
    expect(parentOf).toEqual({ A: 'P', B: 'P' });
    const containers = computeContainers(nodes, parentOf, positions);
    const parent = containers.find(c => c.id === 'P');
    expect(parent).toBeDefined();
    for (const id of ['A', 'B']) {
      const point = positions[id];
      expect(point.x).toBeGreaterThanOrEqual(parent!.rect.x);
      expect(point.y).toBeGreaterThanOrEqual(parent!.rect.y);
      expect(point.x + NODE_WIDTH).toBeLessThanOrEqual(parent!.rect.x + parent!.rect.w);
      expect(point.y + NODE_HEIGHT).toBeLessThanOrEqual(parent!.rect.y + parent!.rect.h);
    }
  });

  it('keeps a single parent and breaks ownership cycles', () => {
    const { parentOf } = containmentLayout(makeNodes(['A', 'B', 'C']), [
      { from: 'A', to: 'B', dir: 'own' },
      { from: 'B', to: 'A', dir: 'own' },
      { from: 'C', to: 'B', dir: 'own' },
    ]);
    expect(parentOf.A).toBe('B');
    expect(parentOf.B).toBeUndefined();
    expect(parentOf.C).toBe('B');
  });

  it('nests containers', () => {
    const nodes = makeNodes(['root', 'mid', 'leaf']);
    const { positions, parentOf } = containmentLayout(nodes, [
      { from: 'mid', to: 'root', dir: 'own' },
      { from: 'leaf', to: 'mid', dir: 'own' },
    ]);
    const containers = computeContainers(nodes, parentOf, positions);
    const root = containers.find(c => c.id === 'root')!;
    const mid = containers.find(c => c.id === 'mid')!;
    expect(root.depth).toBe(0);
    expect(mid.depth).toBe(1);
    expect(mid.rect.x).toBeGreaterThanOrEqual(root.rect.x);
    expect(mid.rect.y).toBeGreaterThanOrEqual(root.rect.y);
    expect(mid.rect.x + mid.rect.w).toBeLessThanOrEqual(root.rect.x + root.rect.w);
    expect(mid.rect.y + mid.rect.h).toBeLessThanOrEqual(root.rect.y + root.rect.h);
  });
});

describe('parseGraphLayout', () => {
  it('reads valid coordinates and ignores garbage', () => {
    const layout = parseGraphLayout('{"a":{"x":1,"y":2},"b":{"x":"no"},"c":null}');
    expect(layout).toEqual({ a: { x: 1, y: 2 } });
  });

  it('returns an empty map for invalid json', () => {
    expect(parseGraphLayout('not json')).toEqual({});
    expect(parseGraphLayout('')).toEqual({});
    expect(parseGraphLayout(null)).toEqual({});
  });
});
