// Outlines of boards that are not rectangles (docs/PRD-designer.md section 8). Pure.
// u and w are the two axes of a board's plane, in x, y, z order.

export type Side = 'min' | 'max';

/** One coordinate of a point: inwards from an edge of the board's rectangle. */
export interface Inset {
  side: Side;
  offset: number;
}

export interface Vertex {
  u: Inset;
  w: Inset;
  /** The edge from this point to the next one is banded. */
  band: boolean;
}

export interface Point {
  u: number;
  w: number;
  band: boolean;
}

export type Range = [number, number];

const place = ({ side, offset }: Inset, [lo, hi]: Range) =>
  side === 'min' ? lo + offset : hi - offset;

export const resolveOutline = (outline: Vertex[], u: Range, w: Range): Point[] =>
  outline.map((v) => ({ u: place(v.u, u), w: place(v.w, w), band: v.band }));

const turn = (a: Point, b: Point, c: Point) =>
  Math.sign(Math.round(((b.u - a.u) * (c.w - a.w) - (b.w - a.w) * (c.u - a.u)) * 1e6));

const within = (a: Point, b: Point, p: Point) =>
  p.u >= Math.min(a.u, b.u) - 1e-6 &&
  p.u <= Math.max(a.u, b.u) + 1e-6 &&
  p.w >= Math.min(a.w, b.w) - 1e-6 &&
  p.w <= Math.max(a.w, b.w) + 1e-6;

function meet(a: Point, b: Point, c: Point, d: Point): boolean {
  const [d1, d2, d3, d4] = [turn(a, b, c), turn(a, b, d), turn(c, d, a), turn(c, d, b)];
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return (
    (d1 === 0 && within(a, b, c)) ||
    (d2 === 0 && within(a, b, d)) ||
    (d3 === 0 && within(c, d, a)) ||
    (d4 === 0 && within(c, d, b))
  );
}

export const area = (points: Point[]) =>
  Math.abs(
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length]!;
      return sum + p.u * q.w - q.u * p.w;
    }, 0),
  ) / 2;

/** A simple polygon with some area, inside the rectangle. */
export function validOutline(points: Point[], u: Range, w: Range): boolean {
  const n = points.length;
  if (n < 3 || area(points) < 1e-3) return false;
  const inside = (value: number, [lo, hi]: Range) => value >= lo - 1e-6 && value <= hi + 1e-6;
  if (!points.every((p) => inside(p.u, u) && inside(p.w, w))) return false;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (Math.hypot(b.u - a.u, b.w - a.w) < 1e-6) return false;
    // Neighbouring edges share a point; the others must not touch at all.
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (meet(a, b, points[j]!, points[(j + 1) % n]!)) return false;
    }
  }
  return true;
}

export const bounds = (points: Point[]): { u: Range; w: Range } => ({
  u: [Math.min(...points.map((p) => p.u)), Math.max(...points.map((p) => p.u))],
  w: [Math.min(...points.map((p) => p.w)), Math.max(...points.map((p) => p.w))],
});

/** The plain rectangle as an outline, with the given sides banded. */
export function rectangleOutline(banded: { uMin: boolean; uMax: boolean; wMin: boolean; wMax: boolean }): Vertex[] {
  const at = (side: Side): Inset => ({ side, offset: 0 });
  return [
    { u: at('min'), w: at('min'), band: banded.wMin },
    { u: at('max'), w: at('min'), band: banded.uMax },
    { u: at('max'), w: at('max'), band: banded.wMax },
    { u: at('min'), w: at('max'), band: banded.uMin },
  ];
}

/** The point at (u, w), measured from the nearer edges and kept inside the rectangle. */
export function vertexAt(vertex: Vertex, u: number, w: number, uRange: Range, wRange: Range): Vertex {
  const inset = (value: number, [lo, hi]: Range): Inset => {
    const inside = Math.min(hi, Math.max(lo, value));
    return inside - lo <= hi - inside
      ? { side: 'min', offset: inside - lo }
      : { side: 'max', offset: hi - inside };
  };
  return { ...vertex, u: inset(u, uRange), w: inset(w, wRange) };
}

/** A new point halfway along the edge that starts at `index`. */
export function splitEdge(outline: Vertex[], index: number, u: Range, w: Range): Vertex[] {
  const points = resolveOutline(outline, u, w);
  const a = points[index]!;
  const b = points[(index + 1) % points.length]!;
  const middle = vertexAt(outline[index]!, (a.u + b.u) / 2, (a.w + b.w) / 2, u, w);
  return [...outline.slice(0, index + 1), middle, ...outline.slice(index + 1)];
}
