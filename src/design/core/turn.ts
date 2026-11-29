// Turning a board by a quarter, and tilting it by any angle. Pure.
import type { Axis, Face } from './cabinet';
import { bodyOf } from './cabinet';
import {
  atBox,
  AXES,
  buildCustom,
  freeFrom,
  ORIENTATIONS,
  planeAxes,
  type CustomBoard,
  type CustomParams,
  type Placing,
  type Rect,
} from './custom';
import { rotate, VIEW_AXES, VIEW_NAMES, type Tilt, type Vector, type ViewName } from './rotate';
import { resolveOutline, vertexAt } from './shape';

const SIZE_OF = { x: 'W', y: 'H', z: 'D' } as const;
const ZERO: Vector = { x: 0, y: 0, z: 0 };
const unit = (axis: Axis, sign = 1): Vector => ({ ...ZERO, [axis]: sign });
const axisOf = (v: Vector) => AXES.find((a) => v[a] !== 0)!;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * A quarter turn clockwise as seen in a view, about the middle of the board's
 * rectangle but kept inside the box where it fits. Size, shape, grain and banding
 * turn with it. Boards measured from this one stay where they are.
 */
export function turnBoard(
  params: CustomParams,
  boards: CustomBoard[],
  id: string,
  view: ViewName,
): CustomBoard[] {
  const board = boards.find((b) => b.id === id);
  const rect = buildCustom(params, boards).rects.get(id);
  if (!board || !rect) return boards;
  const quarter: Tilt = { view, angle: 90 };
  const turned = (axis: Axis) => axisOf(rotate(unit(axis), quarter));
  const still = VIEW_AXES[view].out[0];
  const thicknessAxis = turned(board.thicknessAxis);

  const centre = Object.fromEntries(AXES.map((a) => [a, (rect[a][0] + rect[a][1]) / 2])) as Vector;
  const next = {} as Rect;
  const axes = { ...board.axes };
  for (const axis of AXES) {
    if (axis === still) {
      next[axis] = rect[axis];
      continue;
    }
    const from = AXES.find((a) => turned(a) === axis)!;
    const length = rect[from][1] - rect[from][0];
    const size = bodyOf(params)[SIZE_OF[axis]];
    let lo = Math.round(centre[axis] - length / 2);
    if (length <= size) lo = Math.min(size - length, Math.max(0, lo));
    const hi = lo + length;
    next[axis] = [lo, hi];
    // Faces left on the box outline go on following it.
    const placing: Placing =
      axis === thicknessAxis
        ? near(hi, size)
          ? { at: atBox(1), grow: 'minus' }
          : { at: atBox(0, lo), grow: 'plus' }
        : near(lo, 0) && near(hi, size)
          ? { from: atBox(0), to: atBox(1) }
          : near(hi, size)
            ? { from: { length }, to: atBox(1) }
            : { from: atBox(0, lo), to: { length } };
    axes[axis] = placing;
  }

  const face = (name: Face): Face => {
    const v = rotate(unit(name[1] as Axis, name[0] === '-' ? -1 : 1), quarter);
    const axis = axisOf(v);
    return `${v[axis] < 0 ? '-' : '+'}${axis}`;
  };

  let outline = board.outline;
  if (outline) {
    const [u, w] = planeAxes(board.thicknessAxis);
    const [nu, nw] = planeAxes(thicknessAxis);
    const newCentre = Object.fromEntries(
      AXES.map((a) => [a, (next[a][0] + next[a][1]) / 2]),
    ) as Vector;
    outline = resolveOutline(outline, rect[u], rect[w]).map((point, i) => {
      const offset = { ...centre, [u]: point.u, [w]: point.w };
      for (const a of AXES) offset[a] -= centre[a];
      const moved = rotate(offset, quarter);
      return vertexAt(
        board.outline![i]!,
        newCentre[nu] + moved[nu],
        newCentre[nw] + moved[nw],
        next[nu],
        next[nw],
      );
    });
  }

  let tilt = board.tilt;
  if (tilt) {
    const [axis, sign] = VIEW_AXES[tilt.view].out;
    const direction = rotate(unit(axis, sign), quarter);
    const to = VIEW_NAMES.find((name) => VIEW_AXES[name].out[0] === axisOf(direction))!;
    const [toAxis, toSign] = VIEW_AXES[to].out;
    tilt = { view: to, angle: tilt.angle * direction[toAxis] * toSign };
  }

  const result: CustomBoard = {
    ...board,
    role: thicknessAxis === board.thicknessAxis ? board.role : ORIENTATIONS[thicknessAxis].role,
    thicknessAxis,
    grainAxis: turned(board.grainAxis),
    banded: board.banded.map(face),
    axes,
    ...(outline && { outline }),
    ...(tilt && { tilt }),
  };
  return freeFrom(
    params,
    boards,
    id,
    AXES.filter((a) => a !== still),
  ).map((b) => (b.id === id ? result : b));
}

/** Tilts a board, or sets it straight. Others stop measuring from a tilted board. */
export function tiltBoard(
  params: CustomParams,
  boards: CustomBoard[],
  id: string,
  tilt: Tilt | undefined,
): CustomBoard[] {
  const freed = tilt ? freeFrom(params, boards, id, AXES) : boards;
  return freed.map((board) => {
    if (board.id !== id) return board;
    const { tilt: _, ...straight } = boards.find((b) => b.id === id)!;
    return tilt ? { ...straight, tilt } : straight;
  });
}
