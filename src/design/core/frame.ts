// Turning a whole box about the vertical (docs/PRD-designer.md section 8). Pure.
//
// A positive angle takes the front, which faces +z, round towards +x.
import type { Board, Vector } from './cabinet';

/** Where a turned thing's own coordinates are: turned about Y, then moved. */
export interface Frame {
  /** Degrees. */
  angle: number;
  offset: Vector;
}

export const normalAngle = (angle: number) => ((angle % 360) + 360) % 360;

/** Rounded so that quarter turns come out exact. */
const exact = (value: number) => Math.round(value * 1000) / 1000;

export function turn({ x, y, z }: Vector, angle: number): Vector {
  const a = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return { x: exact(x * cos + z * sin), y, z: exact(z * cos - x * sin) };
}

export const toWorld = (point: Vector, { angle, offset }: Frame): Vector => {
  const turned = turn(point, angle);
  return { x: turned.x + offset.x, y: turned.y + offset.y, z: turned.z + offset.z };
};

/** The four corners of a W by D plan, turned about its rear left corner. */
export const corners = (W: number, D: number, angle: number): Vector[] =>
  [
    [0, 0],
    [W, 0],
    [W, D],
    [0, D],
  ].map(([x, z]) => turn({ x: x!, y: 0, z: z! }, angle));

const least = (values: number[]) => Math.min(...values);
const most = (values: number[]) => Math.max(...values);

/** The upright rectangle round a turned box, and the frame that puts it at `position`. */
export function standing(W: number, D: number, angle: number, position: Vector) {
  const points = corners(W, D, angle);
  const x = points.map((p) => p.x);
  const z = points.map((p) => p.z);
  return {
    width: exact(most(x) - least(x)),
    depth: exact(most(z) - least(z)),
    frame: {
      angle,
      offset: { x: position.x - least(x), y: position.y, z: position.z - least(z) },
    },
  };
}

/** The upright box round a board where it really is. Tilts and outlines are not followed. */
export function extent(board: Board) {
  const { position: p, size: s, frame } = board;
  const points = [0, s.x].flatMap((x) =>
    [0, s.y].flatMap((y) =>
      [0, s.z].map((z) => {
        const point = { x: p.x + x, y: p.y + y, z: p.z + z };
        return frame ? toWorld(point, frame) : point;
      }),
    ),
  );
  const range = (axis: 'x' | 'y' | 'z') => {
    const values = points.map((point) => point[axis]);
    return [least(values), most(values)] as const;
  };
  return { x: range('x'), y: range('y'), z: range('z') };
}

/** Whether two plans, each given by its corners in order, share any room. */
export function plansOverlap(a: Vector[], b: Vector[]): boolean {
  return [a, b].every((plan) =>
    plan.every((from, i) => {
      const to = plan[(i + 1) % plan.length]!;
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      if (length === 0) return true;
      const across = { x: (to.z - from.z) / length, z: (from.x - to.x) / length };
      const span = (points: Vector[]) => {
        const values = points.map((p) => p.x * across.x + p.z * across.z);
        return [least(values), most(values)] as const;
      };
      const [aFrom, aTo] = span(a);
      const [bFrom, bTo] = span(b);
      // A hair of overlap is rounding, not a clash.
      return Math.min(aTo, bTo) - Math.max(aFrom, bFrom) > 0.01;
    }),
  );
}
