// Compartments seen from the front, and what can be put in them
// (docs/PRD-designer.md section 8). Pure.
//
// Nothing about compartments is stored: they are the gaps between the uprights and
// the flat boards, so any custom box has them, however it was made.
import { FACTORY_CABINET, type Axis, type Board } from './cabinet';
import {
  atBox,
  atFace,
  buildCustom,
  isLength,
  overlaps,
  removeBoard,
  type CustomBoard,
  type CustomParams,
  type End,
  type Placing,
  type Ref,
} from './custom';

/** One edge of a compartment: a board's face, or the box outline. */
export interface Bound {
  board: Board | null;
  at: number;
}

export interface Compartment {
  left: Bound;
  right: Bound;
  bottom: Bound;
  top: Bound;
}

type Along = 'x' | 'y';

const { reveal: REVEAL, doorGap: GAP, shelfSetback: SETBACK } = FACTORY_CABINET;
const SIZE_OF = { x: 'W', y: 'H', z: 'D' } as const;

const start = (b: Board, k: Axis) => b.position[k];
const end = (b: Board, k: Axis) => b.position[k] + b.size[k];

/** Boards standing across `axis` on the line through `other`. */
const walls = (boards: Board[], axis: Along, other: number) => {
  const cross = axis === 'x' ? 'y' : 'x';
  return boards.filter(
    (b) =>
      b.thicknessAxis === axis &&
      !b.tilt &&
      !b.drawer &&
      start(b, cross) < other &&
      end(b, cross) > other,
  );
};

/** The two bounds around `value`, or null inside a board. */
function between(boards: Board[], axis: Along, value: number, other: number, size: number) {
  let low: Bound = { board: null, at: 0 };
  let high: Bound = { board: null, at: size };
  for (const board of walls(boards, axis, other)) {
    if (start(board, axis) < value && end(board, axis) > value) return null;
    if (end(board, axis) <= value && end(board, axis) >= low.at) low = { board, at: end(board, axis) };
    if (start(board, axis) >= value && start(board, axis) <= high.at)
      high = { board, at: start(board, axis) };
  }
  return [low, high] as const;
}

export function compartmentAt(
  params: CustomParams,
  boards: Board[],
  x: number,
  y: number,
): Compartment | null {
  if (!(x > 0 && x < params.W && y > 0 && y < params.H)) return null;
  const across = between(boards, 'x', x, y, params.W);
  const up = between(boards, 'y', y, x, params.H);
  if (!across || !up) return null;
  const [left, right] = across;
  const [bottom, top] = up;
  return { left, right, bottom, top };
}

/** Every compartment once. */
export function compartments(params: CustomParams, boards: Board[]): Compartment[] {
  const lines = (axis: Along, size: number) =>
    [
      ...new Set([
        0,
        size,
        ...boards
          .filter((b) => b.thicknessAxis === axis && !b.tilt && !b.drawer)
          .flatMap((b) => [start(b, axis), end(b, axis)]),
      ]),
    ]
      .filter((v) => v >= 0 && v <= size)
      .sort((a, b) => a - b);
  const middles = (values: number[]) => values.slice(1).map((v, i) => (v + values[i]!) / 2);

  const found = new Map<string, Compartment>();
  for (const x of middles(lines('x', params.W)))
    for (const y of middles(lines('y', params.H))) {
      const field = compartmentAt(params, boards, x, y);
      if (field)
        found.set(
          [field.left.at, field.right.at, field.bottom.at, field.top.at].join(),
          field,
        );
    }
  return [...found.values()];
}

/** The same place on the box as it grows: a share of its size, and the rest in mm. */
export const placed = (params: CustomParams, axis: Axis, value: number, from: number): Ref => {
  const size = params[SIZE_OF[axis]];
  const share = Math.round((from / size) * 1000) / 1000;
  return atBox(share, Math.round((value - share * size) * 1000) / 1000);
};

const toLow = (bound: Bound): Ref => (bound.board ? atFace(bound.board.id, 'max') : atBox(0));
const toHigh = (bound: Bound): Ref => (bound.board ? atFace(bound.board.id, 'min') : atBox(1));

const behind = (custom: CustomBoard[]): Ref => {
  const back = custom.find((b) => b.role === 'back' && !b.tilt);
  return back ? atFace(back.id, 'max') : atBox(0);
};

/** A shelf or divider filling a compartment from side to side, its face at `face`. */
function wall(
  custom: CustomBoard[],
  field: Compartment,
  axis: Along,
  face: Ref,
  id: string,
  name: string | undefined,
): CustomBoard {
  const span: Placing =
    axis === 'x'
      ? { from: toLow(field.bottom), to: toHigh(field.top) }
      : { from: toLow(field.left), to: toHigh(field.right) };
  const own: Placing = { at: face, grow: 'plus' };
  return {
    id,
    role: axis === 'x' ? 'side' : 'shelf',
    ...(name && { name }),
    material: 'carcass',
    thicknessAxis: axis,
    grainAxis: axis === 'x' ? 'y' : 'x',
    banded: ['+z'],
    axes: {
      x: axis === 'x' ? own : span,
      y: axis === 'x' ? span : own,
      z: { from: behind(custom), to: atBox(1, axis === 'x' ? 0 : -SETBACK) },
    },
  };
}

/**
 * Splits a compartment by an upright (`x`) or a shelf (`y`) centred on `at`,
 * which snaps to the middle when within `snap` of it.
 */
export function split(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  axis: Along,
  at: number,
  snap: number,
  id: string,
  name?: string,
): CustomBoard[] {
  const [low, high] = axis === 'x' ? [field.left, field.right] : [field.bottom, field.top];
  const half = params.T / 2;
  if (high.at - low.at <= params.T) return custom;
  const middle = (low.at + high.at) / 2;
  const centre =
    Math.abs(at - middle) <= snap
      ? middle
      : Math.min(high.at - half, Math.max(low.at + half, Math.round(at)));
  const face = placed(params, axis, centre - half, centre);
  return [...custom, wall(custom, field, axis, face, id, name)];
}

/** Shelves spaced evenly. */
export function addShelves(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  count: number,
  newId: () => string,
): CustomBoard[] {
  const space = (field.top.at - field.bottom.at - count * params.T) / (count + 1);
  if (!(space > 0)) return custom;
  const shelves = Array.from({ length: count }, (_, i) => {
    const y = field.bottom.at + space * (i + 1) + params.T * i;
    const face = placed(params, 'y', y, y + params.T / 2);
    return wall(custom, field, 'y', face, newId(), undefined);
  });
  return [...custom, ...shelves];
}

/** The compartment as if it had no shelves: what a number of shelves applies to. */
export const sectionAt = (params: CustomParams, boards: Board[], x: number, y: number) =>
  compartmentAt(
    params,
    boards.filter((b) => b.role !== 'shelf'),
    x,
    y,
  );

export const shelvesIn = (boards: Board[], section: Compartment): string[] =>
  boards
    .filter((b) => {
      const x = b.position.x + b.size.x / 2;
      const y = b.position.y + b.size.y / 2;
      return (
        b.role === 'shelf' &&
        b.thicknessAxis === 'y' &&
        !b.tilt &&
        !b.drawer &&
        x > section.left.at &&
        x < section.right.at &&
        y > section.bottom.at &&
        y < section.top.at
      );
    })
    .map((b) => b.id);

/**
 * Replaces the shelves of a section by `count` evenly spaced ones. Returns the
 * boards unchanged when they do not fit, or there is nothing to do.
 */
export function setShelves(
  params: CustomParams,
  custom: CustomBoard[],
  section: Compartment,
  count: number,
  newId: () => string,
): CustomBoard[] {
  const old = shelvesIn(buildCustom(params, custom).boards, section);
  if (count === 0 && old.length === 0) return custom;
  const bare = old.reduce((list, id) => deleteBoard(params, list, id), custom);
  if (count === 0) return bare;
  const x = (section.left.at + section.right.at) / 2;
  const y = (section.bottom.at + section.top.at) / 2;
  const empty = compartmentAt(params, buildCustom(params, bare).boards, x, y);
  if (!empty) return custom;
  const filled = addShelves(params, bare, empty, count, newId);
  return filled === bare ? custom : filled;
}

/** Fronts covering some of a compartment. A blind front is part of the carcass. */
export function doorsOn(boards: Board[], field: Compartment): string[] {
  return boards
    .filter(
      (b) =>
        b.material === 'front' &&
        b.thicknessAxis === 'z' &&
        b.role !== 'blind' &&
        // More than the lap a neighbouring door has over the board between them.
        Math.min(end(b, 'x'), field.right.at) - Math.max(start(b, 'x'), field.left.at) > 1 &&
        Math.min(end(b, 'y'), field.top.at) - Math.max(start(b, 'y'), field.bottom.at) > 1,
    )
    .map((b) => b.id);
}

/** Whether the board on this side has another compartment, not just the outside, beyond it. */
export function isShared(boards: Board[], field: Compartment, side: keyof Compartment): boolean {
  const axis: Along = side === 'left' || side === 'right' ? 'x' : 'y';
  const low = side === 'left' || side === 'bottom';
  const { board } = field[side];
  if (!board) return false;
  const through =
    axis === 'x' ? (field.bottom.at + field.top.at) / 2 : (field.left.at + field.right.at) / 2;
  return walls(boards, axis, through).some(
    (b) =>
      b.id !== board.id &&
      (low ? end(b, axis) <= start(board, axis) : start(b, axis) >= end(board, axis)),
  );
}

/**
 * What changes when a compartment is given another width (`x`) or height (`y`):
 * the board shared with the next compartment on the right or above, failing that
 * the one on the left or below, failing that the box itself.
 */
export function moves(boards: Board[], field: Compartment, axis: Along): keyof Compartment | 'box' {
  const sides = axis === 'x' ? (['right', 'left'] as const) : (['top', 'bottom'] as const);
  return sides.find((side) => isShared(boards, field, side)) ?? 'box';
}

/**
 * Gives a compartment an exact size. A moved board is measured from the other
 * side of the compartment from then on, so the size holds when the box changes.
 * Returns null when there is no room for it.
 */
export function resize(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  axis: Along,
  size: number,
): { params: CustomParams; boards: CustomBoard[] } | null {
  const [low, high] = axis === 'x' ? [field.left, field.right] : [field.bottom, field.top];
  const by = size - (high.at - low.at);
  if (!(size > 0) || Math.abs(by) < 1e-6) return null;
  const before = buildCustom(params, custom);
  const side = moves(before.boards, field, axis);

  if (side === 'box') {
    const key = SIZE_OF[axis];
    const next = { ...params, [key]: Math.round((params[key] + by) * 1000) / 1000 };
    return buildCustom(next, custom).errors.length > before.errors.length
      ? null
      : { params: next, boards: custom };
  }

  const forward = side === 'right' || side === 'top';
  const moving = field[side].board!;
  // The compartment on the far side has to keep some size.
  const past = forward ? end(moving, axis) + 0.5 : start(moving, axis) - 0.5;
  const next = compartmentAt(
    params,
    before.boards,
    axis === 'x' ? past : (field.left.at + field.right.at) / 2,
    axis === 'y' ? past : (field.bottom.at + field.top.at) / 2,
  );
  if (next) {
    const room =
      axis === 'x' ? next.right.at - next.left.at : next.top.at - next.bottom.at;
    if (by >= room) return null;
  }

  const anchor = forward ? low : high;
  const face: Ref = anchor.board
    ? atFace(anchor.board.id, forward ? 'max' : 'min', forward ? size : -size)
    : atBox(forward ? 0 : 1, forward ? size : -size);
  const placed = (at: Ref) =>
    custom.map((b) =>
      b.id === moving.id
        ? { ...b, axes: { ...b.axes, [axis]: { at, grow: forward ? 'plus' : 'minus' } as const } }
        : b,
    );
  let boards = placed(face);
  if (buildCustom(params, boards).errors.length > before.errors.length) {
    // Measuring from there would go in a circle: move it by the difference instead.
    const own = custom.find((b) => b.id === moving.id)!.axes[axis];
    if (!('at' in own)) return null;
    boards = custom.map((b) =>
      b.id === moving.id
        ? {
            ...b,
            axes: {
              ...b.axes,
              [axis]: { ...own, at: { ...own.at, offset: own.at.offset + (forward ? by : -by) } },
            },
          }
        : b,
    );
    if (buildCustom(params, boards).errors.length > before.errors.length) return null;
  }
  return { params, boards };
}

/**
 * Where a door over this edge ends. The outermost board is covered whole; one
 * with another compartment beyond is shared, half to each.
 */
export function doorEdge(boards: Board[], field: Compartment, side: keyof Compartment): Ref {
  const axis: Along = side === 'left' || side === 'right' ? 'x' : 'y';
  const low = side === 'left' || side === 'bottom';
  const { board } = field[side];
  const inward = low ? 1 : -1;
  if (!board) return atBox(low ? 0 : 1, inward * REVEAL);
  return isShared(boards, field, side)
    ? atFace(board.id, low ? 'max' : 'min', -inward * (board.size[axis] / 2 - GAP / 2))
    : atFace(board.id, low ? 'min' : 'max', inward * REVEAL);
}

/**
 * Deletes a board. Shelves and uprights that ended on it reach on to the next
 * board, where that does not run them into something.
 */
export function deleteBoard(
  params: CustomParams,
  custom: CustomBoard[],
  id: string,
): CustomBoard[] {
  // A drawer goes as one.
  const drawer = custom.find((b) => b.id === id)?.drawer;
  if (drawer) return custom.filter((b) => b.drawer !== drawer);
  const { boards } = buildCustom(params, custom);
  const gone = boards.find((b) => b.id === id);
  // Already gone, as part of a drawer.
  if (!custom.some((b) => b.id === id)) return custom;
  const axis = gone?.thicknessAxis;
  let result = custom;
  if (gone && !gone.tilt && (axis === 'x' || axis === 'y')) {
    const cross = axis === 'x' ? 'y' : 'x';
    const centre = start(gone, axis) + gone.size[axis] / 2;
    for (const other of boards) {
      if (other.id === id || other.tilt || other.drawer) continue;
      if (other.thicknessAxis === 'z' || other.thicknessAxis === axis) continue;
      const placing = result.find((b) => b.id === other.id)!.axes[axis];
      if ('at' in placing) continue;
      const rest = boards.filter((b) => b.id !== id && b.id !== other.id);
      const through = start(other, cross) + other.size[cross] / 2;
      const around = between(rest, axis, centre, through, params[SIZE_OF[axis]]);
      if (!around) continue;
      const reach = (value: End): End => {
        if (isLength(value) || value.to !== id) return value;
        const ref = value.side === 'max' ? toLow(around[0]) : toHigh(around[1]);
        return { ...ref, offset: value.offset };
      };
      const next = { from: reach(placing.from), to: reach(placing.to) };
      const tried = result.map((b) =>
        b.id === other.id ? { ...b, axes: { ...b.axes, [axis]: next } } : b,
      );
      const clashes = (list: CustomBoard[]) =>
        overlaps(buildCustom(params, list).boards.filter((b) => b.id !== id)).length;
      if (clashes(tried) <= clashes(result)) result = tried;
    }
  }
  return removeBoard(params, result, id);
}
