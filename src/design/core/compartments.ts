// Compartments seen from the front, and what can be put in them
// (docs/PRD-designer.md section 8). Pure.
//
// Nothing about compartments is stored: they are the gaps between the uprights and
// the flat boards, so any custom box has them, however it was made.
import type { Axis, Board } from './cabinet';
import { bodyOf } from './cabinet';
import { hold, loosened, restack, shelfStack, stackRef, unstack, type Stack } from './stack';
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
import { drawersIn } from './openings';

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
      !b.removable &&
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
  if (!(x > 0 && x < params.W && y > 0 && y < bodyOf(params).H)) return null;
  const across = between(boards, 'x', x, y, params.W);
  const up = between(boards, 'y', y, x, bodyOf(params).H);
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
          .filter((b) => b.thicknessAxis === axis && !b.tilt && !b.drawer && !b.removable)
          .flatMap((b) => [start(b, axis), end(b, axis)]),
      ]),
    ]
      .filter((v) => v >= 0 && v <= size)
      .sort((a, b) => a - b);
  const middles = (values: number[]) => values.slice(1).map((v, i) => (v + values[i]!) / 2);

  const found = new Map<string, Compartment>();
  for (const x of middles(lines('x', params.W)))
    for (const y of middles(lines('y', bodyOf(params).H))) {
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
  const size = bodyOf(params)[SIZE_OF[axis]];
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
      // The full depth: a board that divides reaches the front edges of the sides.
      z: { from: behind(custom), to: atBox(1) },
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
  const inside = new Set(shelvesIn(buildCustom(params, custom).boards, field));
  const kept = custom.flatMap((board) => {
    if (!inside.has(board.id)) return [board];
    const placing = board.axes.x;
    if (axis === 'y') {
      // A fixed shelf takes the place of a removable one at its height.
      const own = buildCustom(params, custom).boards.find((b) => b.id === board.id)!;
      return end(own, 'y') > centre - half && start(own, 'y') < centre + half ? [] : [board];
    }
    if ('at' in placing) return [board];
    // An upright through a removable shelf leaves one on each side of it.
    return [
      { ...board, axes: { ...board.axes, x: { from: placing.from, to: atFace(id, 'min', -params.shelfClearance) } } },
      {
        ...board,
        id: `${board.id}-${id}`,
        axes: { ...board.axes, x: { from: atFace(id, 'max', params.shelfClearance), to: placing.to } },
      },
    ];
  });
  if (axis === 'x') {
    const face = placed(params, axis, centre - half, centre);
    return [...kept, wall(custom, field, axis, face, id, name)];
  }
  return addToStack(params, custom, kept, field, centre, centre === middle, id, name);
}

/**
 * Puts a fixed shelf into a compartment. Dropped in the middle, it leaves equal
 * shares, with the shelves already stacked there; dropped elsewhere, the space
 * under it is held.
 */
function addToStack(
  params: CustomParams,
  custom: CustomBoard[],
  kept: CustomBoard[],
  field: Compartment,
  centre: number,
  halved: boolean,
  id: string,
  name: string | undefined,
): CustomBoard[] {
  const below = Math.round((centre - params.T / 2 - field.bottom.at) * 1000) / 1000;
  const found = stackedIn(custom, field);
  const stack: Omit<Stack, 'index' | 'spaces'> = found?.stack ?? {
    id,
    low: toLow(field.bottom),
    high: toHigh(field.top),
    gap: 'T',
    edge: 'to',
  };
  const spaces = found?.stack.spaces ?? [null];
  const space = found?.space ?? 0;
  const old = spaces[space]!;
  const half = old === null ? null : Math.round(((old - params.T) / 2) * 1000) / 1000;
  const parts = halved
    ? [half, half]
    : [below, old === null ? null : Math.round((old - params.T - below) * 1000) / 1000];
  const next = loosened(
    [...spaces.slice(0, space), ...parts, ...spaces.slice(space + 1)],
    space + 1,
  );
  const moved = restack(kept, stack.id, next, (i) => (i >= space ? i + 1 : i));
  const face = stackRef({ ...stack, spaces: next, index: space });
  return [...moved, wall(custom, field, 'y', face, id, name)];
}

/** The stack of fixed shelves bounding a compartment, and which of its spaces that is. */
function stackedIn(custom: CustomBoard[], field: Compartment) {
  const sideways = JSON.stringify({ from: toLow(field.left), to: toHigh(field.right) });
  for (const [bound, above] of [
    [field.bottom, 1],
    [field.top, 0],
  ] as const) {
    const board = custom.find((b) => b.id === bound.board?.id);
    const stack = board && !board.removable ? shelfStack(board) : undefined;
    // Only shelves running the same way across belong together.
    if (stack && JSON.stringify(board!.axes.x) === sideways)
      return { stack, space: stack.index + above };
  }
  return null;
}

/** The removable shelves inside a compartment. */
export const shelvesIn = (boards: Board[], field: Compartment): string[] =>
  boards
    .filter((board) => {
      const x = board.position.x + board.size.x / 2;
      const y = board.position.y + board.size.y / 2;
      return (
        board.removable &&
        !board.tilt &&
        x > field.left.at &&
        x < field.right.at &&
        y > field.bottom.at &&
        y < field.top.at
      );
    })
    .map((board) => board.id);

/** Removable shelves spaced evenly, a little narrower than the compartment. */
export function addShelves(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  count: number,
  newId: () => string,
): CustomBoard[] {
  const space = (field.top.at - field.bottom.at - count * params.T) / (count + 1);
  if (!(space > 0)) return custom;
  const ids = Array.from({ length: count }, newId);
  const stack: Omit<Stack, 'index'> = {
    id: ids[0]!,
    low: toLow(field.bottom),
    high: toHigh(field.top),
    spaces: Array<number | null>(count + 1).fill(null),
    gap: 'T',
    edge: 'to',
  };
  const shelves = ids.map((id, index): CustomBoard => {
    const face = stackRef({ ...stack, index });
    const shelf = wall(custom, field, 'y', face, id, undefined);
    return setRemovable(shelf, true, params);
  });
  return [...custom, ...shelves];
}

/**
 * Makes a shelf removable or fixed. A removable one has clearance at the sides
 * and stands back from the front; a fixed one fills the width and the depth.
 */
export function setRemovable(
  board: CustomBoard,
  removable: boolean,
  { shelfClearance, shelfSetback }: Pick<CustomParams, 'shelfClearance' | 'shelfSetback'>,
): CustomBoard {
  if (!!board.removable === removable) return board;
  const by = removable ? shelfClearance : -shelfClearance;
  /** The front end, moved only where it stands where the other kind would. */
  const front = (placing: Placing): Placing => {
    if ('at' in placing || isLength(placing.to)) return placing;
    const { to } = placing;
    if (to.to !== null || to.at !== 1) return placing;
    const [from, offset] = removable ? [0, -shelfSetback] : [-shelfSetback, 0];
    return Math.abs(to.offset - from) < 1e-6 ? { ...placing, to: { ...to, offset } } : placing;
  };
  const move = (value: End, offset: number): End =>
    isLength(value) ? value : { ...value, offset: value.offset + offset };
  const placing = board.axes.x;
  const x: Placing =
    'at' in placing ? placing : { from: move(placing.from, by), to: move(placing.to, -by) };
  const { removable: _, ...plain } = board;
  return { ...plain, ...(removable && { removable }), axes: { ...board.axes, x, z: front(board.axes.z) } };
}

/**
 * Replaces the removable shelves of a compartment, and any drawers in it, by
 * `count` evenly spaced shelves. Returns the boards unchanged when they do not
 * fit, or there is nothing to do.
 */
export function setShelves(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  count: number,
  newId: () => string,
): CustomBoard[] {
  const { boards } = buildCustom(params, custom);
  const old = new Set(shelvesIn(boards, field));
  const drawers = new Set(count > 0 ? drawersIn(boards, field) : []);
  if (count === 0 && old.size === 0) return custom;
  const bare = custom.filter((b) => !old.has(b.id) && !(b.drawer && drawers.has(b.drawer)));
  if (count === 0) return bare;
  const filled = addShelves(params, bare, field, count, newId);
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
  const stacked = axis === 'y' ? stackedIn(custom, field) : null;
  // The whole space of a stack is not one of its shares.
  if (stacked) {
    const boards = hold(custom, stacked.stack, stacked.space, size);
    return buildCustom(params, boards).errors.length > before.errors.length
      ? null
      : { params, boards };
  }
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
export function doorEdge(
  params: CustomParams,
  boards: Board[],
  field: Compartment,
  side: keyof Compartment,
): Ref {
  const axis: Along = side === 'left' || side === 'right' ? 'x' : 'y';
  const low = side === 'left' || side === 'bottom';
  const { board } = field[side];
  const inward = low ? 1 : -1;
  if (!board) return atBox(low ? 0 : 1, inward * params.reveal);
  // The double top of two bodies is one joint: fronts part at it, half a gap to each side.
  if (axis === 'y' && ((!low && board.id === 'top-lower') || (low && board.id === 'bottom-upper')))
    return low ? atFace('bottom-upper', 'min', params.doorGap / 2) : atFace('top-lower', 'max', -params.doorGap / 2);
  return isShared(boards, field, side)
    ? atFace(board.id, low ? 'max' : 'min', -inward * (board.size[axis] / 2 - params.doorGap / 2))
    : atFace(board.id, low ? 'min' : 'max', inward * params.reveal);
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
  const stack = shelfStack(custom.find((b) => b.id === id)!);
  let result = stack ? unstack(params, custom, stack) : custom;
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
      const around = between(rest, axis, centre, through, bodyOf(params)[SIZE_OF[axis]]);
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
