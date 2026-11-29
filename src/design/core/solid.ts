// The space a board takes up, outline, tilt and all. Pure.
import type { Axis, Board } from './cabinet';
import { rotate, VIEW_AXES, type Vector, type ViewName } from './rotate';

const AXES: Axis[] = ['x', 'y', 'z'];

const add = (a: Vector, b: Vector): Vector => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vector, b: Vector): Vector => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vector, b: Vector): Vector => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

/** The middle of a board, which a tilt turns it about. */
export const middle = ({ position: p, size: s }: Board): Vector => ({
  x: p.x + s.x / 2,
  y: p.y + s.y / 2,
  z: p.z + s.z / 2,
});

/** Where a point of the untilted board really is. */
function place(board: Board, point: Vector): Vector {
  if (!board.tilt) return point;
  const centre = middle(board);
  return add(centre, rotate(sub(point, centre), board.tilt));
}

/** The corners of the board's face on its near side along the thickness, untilted. */
function outline(board: Board): Vector[] {
  const t = board.thicknessAxis;
  const [u, w] = AXES.filter((a) => a !== t) as [Axis, Axis];
  const { position: p, size: s } = board;
  const points = board.points ?? [
    { u: p[u], w: p[w] },
    { u: p[u] + s[u], w: p[w] },
    { u: p[u] + s[u], w: p[w] + s[w] },
    { u: p[u], w: p[w] + s[w] },
  ];
  return points.map((point) => ({ ...p, [u]: point.u, [w]: point.w }));
}

const pushed = (board: Board, point: Vector): Vector => ({
  ...point,
  [board.thicknessAxis]: point[board.thicknessAxis] + board.size[board.thicknessAxis],
});

/** Cuts a simple polygon into triangles, by taking off one ear at a time. */
function triangles(points: Vector[], normal: Vector): Vector[][] {
  const turn = (a: Vector, b: Vector, c: Vector) => dot(cross(sub(b, a), sub(c, b)), normal);
  // The sign of the whole area says which way the corners run.
  const origin = points[0]!;
  const winding = Math.sign(
    points.reduce(
      (sum, p, i) =>
        sum + dot(cross(sub(p, origin), sub(points[(i + 1) % points.length]!, origin)), normal),
      0,
    ),
  );
  const rest = [...points];
  const result: Vector[][] = [];
  while (rest.length > 3) {
    const found = rest.findIndex((b, i) => {
      const a = rest[(i + rest.length - 1) % rest.length]!;
      const c = rest[(i + 1) % rest.length]!;
      const bend = turn(a, b, c) * winding;
      if (Math.abs(bend) < 1e-9) return true;
      return (
        bend > 0 &&
        !rest.some(
          (p) =>
            p !== a &&
            p !== b &&
            p !== c &&
            [turn(a, b, p), turn(b, c, p), turn(c, a, p)].every((s) => s * winding >= 0),
        )
      );
    });
    const i = Math.max(found, 0);
    const a = rest[(i + rest.length - 1) % rest.length]!;
    const b = rest[i]!;
    const c = rest[(i + 1) % rest.length]!;
    if (Math.abs(turn(a, b, c)) > 1e-9) result.push([a, b, c]);
    rest.splice(i, 1);
  }
  result.push(rest);
  return result;
}

/** A convex piece of a board. */
interface Prism {
  corners: Vector[];
  edges: Vector[];
  normals: Vector[];
}

function prisms(board: Board): Prism[] {
  const normal: Vector = { x: 0, y: 0, z: 0, [board.thicknessAxis]: 1 };
  const direction = (v: Vector) => (board.tilt ? rotate(v, board.tilt) : v);
  const points = outline(board);
  const faces = board.points ? triangles(points, normal) : [points];
  return faces.map((face) => {
    const sides = face.map((p, i) => sub(face[(i + 1) % face.length]!, p));
    return {
      corners: [...face, ...face.map((p) => pushed(board, p))].map((p) => place(board, p)),
      edges: [normal, ...sides].map(direction),
      normals: [normal, ...sides.map((side) => cross(side, normal))].map(direction),
    };
  });
}

/** Convex pieces overlap unless some direction keeps their shadows apart. */
function intersect(a: Prism, b: Prism): boolean {
  const axes = [...a.normals, ...b.normals, ...a.edges.flatMap((e) => b.edges.map((f) => cross(e, f)))];
  return axes.every((axis) => {
    const length = Math.sqrt(dot(axis, axis));
    if (length < 1e-9) return true;
    const shadowA = a.corners.map((c) => dot(c, axis) / length);
    const shadowB = b.corners.map((c) => dot(c, axis) / length);
    return (
      Math.min(Math.max(...shadowA), Math.max(...shadowB)) -
        Math.max(Math.min(...shadowA), Math.min(...shadowB)) >
      1e-6
    );
  });
}

/** Pairs of boards that take the same space. A back in its grooves is one such. */
export function overlaps(boards: Board[]): [Board, Board][] {
  const pieces = boards.map(prisms);
  return boards.flatMap((a, i) =>
    boards.slice(i + 1).flatMap((b, j): [Board, Board][] =>
      pieces[i]!.some((p) => pieces[i + 1 + j]!.some((q) => intersect(p, q))) ? [[a, b]] : [],
    ),
  );
}

/** Convex hull of flat points, going round. */
function hull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const chain: [number, number][] = [];
    for (const p of list) {
      while (chain.length > 1 && turn(chain.at(-2)!, chain.at(-1)!, p) <= 1e-9) chain.pop();
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** What a board looks like in a flat view, as pairs of the view's across and up coordinates. */
export function silhouette(board: Board, view: ViewName): [number, number][] {
  const across = VIEW_AXES[view].right[0];
  const up = VIEW_AXES[view].up[0];
  const flat = (p: Vector): [number, number] => [p[across], p[up]];
  // Seen face on, the outline keeps its inner corners.
  const faceOn =
    board.thicknessAxis === VIEW_AXES[view].out[0] && (!board.tilt || board.tilt.view === view);
  const points = outline(board);
  if (faceOn) return points.map((p) => flat(place(board, p)));
  return hull(
    prisms(board)
      .flatMap((piece) => piece.corners)
      .map(flat),
  );
}
