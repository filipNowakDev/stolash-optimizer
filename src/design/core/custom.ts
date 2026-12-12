// Boxes built board by board (docs/PRD-designer.md section 8). Pure.
//
// A board does not store its size. On each axis it says where it starts and ends,
// relative to the box outline or to a face of another board, so it follows them
// when anything changes size.
import {
  blindBehind,
  carcassDepth,
  doorFromBlind,
  type Axis,
  type Board,
  type BoardRole,
  type CarcassParams,
  type Face,
  type MaterialSlot,
  bodyOf,
  ownPlinth,
  sidesToFloor,
  shelfStandsBack,
  splitAt,
} from './cabinet';
import type { Milling } from './finish';
import type { Tilt } from './rotate';
import { overlaps } from './solid';
import { spacesBetween, stackRef, type Stack } from './stack';
import { bounds, resolveOutline, validOutline, type Point, type Side, type Vertex } from './shape';

export type { Side };

export type Ref =
  /** The box outline: at 0 is its start, 1 its end, 0.5 the middle. */
  /** With `stack`, a place among stacked shelves or drawers instead of `at`. */
  | { to: null; at: number; offset: number; stack?: Stack }
  /** A face of another board. */
  | { to: string; side: Side; offset: number };

export type End = Ref | { length: number };

export type Placing =
  /** Along the thickness: one face, and which way the board lies from it. */
  | { at: Ref; grow: 'plus' | 'minus' }
  /** In its plane: two ends, at most one of them a length from the other. */
  | { from: End; to: End };

export interface CustomBoard {
  id: string;
  role: BoardRole;
  /** The user's name for it; the role names it when absent. */
  name?: string;
  material: MaterialSlot;
  thicknessAxis: Axis;
  grainAxis: Axis;
  banded: Face[];
  axes: Record<Axis, Placing>;
  /** Absent for a rectangle. The rectangle the axes give still places the board. */
  outline?: Vertex[];
  /** Turned off the square, about its middle. */
  tilt?: Tilt;
  /** Shared by the boards of one drawer: they are deleted together. */
  drawer?: string;
  /** Bought, not cut: drawn, but not a part. */
  hardware?: boolean;
  /** When it is not the thickness of its material slot. */
  thickness?: number;
  /** Which side a door hangs on. Absent, it hangs on the side of the box it is nearer. */
  hinge?: 'left' | 'right';
  /** Part of a drawer that sits behind a door. */
  inner?: boolean;
  /** A shelf resting on pins: it is inside a compartment and divides nothing. */
  removable?: boolean;
  /** A door hung on a fixed front rather than on the cabinet: blind corner hinges. */
  onFixed?: boolean;
  /** A front's own milling, in place of the box's. */
  milling?: Milling;
  /** The id of the drawer type that made it. */
  drawerType?: string;
  /** Which bought piece this is, when it is cut to length: see innerFront.ts. */
  item?: 'frontPiece' | 'frontPieceGroove' | 'gallery' | 'glass' | 'boxcap' | 'ubFront' | 'ubRail';
}

/** The size of a box, its board thicknesses and the gaps its fillings leave. */
export type CustomParams = Pick<
  CarcassParams,
  'W' | 'H' | 'D' | 'T' | 'Tf' | 'Tb' | 'reveal' | 'doorGap' | 'shelfClearance' | 'shelfSetback' | 'innerSetback' | 'legs' | 'base' | 'plinthSetback' | 'Td'
> & {
  /** Height of the joint of two bodies from the floor; 0 or absent for one body. */
  split?: number;
};

export const AXES: Axis[] = ['x', 'y', 'z'];
const SIZE_OF = { x: 'W', y: 'H', z: 'D' } as const;
const THICKNESS_OF = { carcass: 'T', front: 'Tf', back: 'Tb' } as const;

export const atBox = (at: number, offset = 0): Ref => ({ to: null, at, offset });
export const atFace = (to: string, side: Side, offset = 0): Ref => ({ to, side, offset });
export const isLength = (end: End): end is { length: number } => 'length' in end;

export type CustomReason = 'positive' | 'noRoom' | 'cycle' | 'missing' | 'outline';

export interface CustomError {
  reason: CustomReason;
  board?: string;
  axis?: Axis;
  field?: keyof CustomParams;
}

class Failure extends Error {
  constructor(readonly error: CustomError) {
    super(error.reason);
  }
}

export type Rect = Record<Axis, [number, number]>;

export const planeAxes = (thickness: Axis) => AXES.filter((a) => a !== thickness) as [Axis, Axis];

/** Narrow faces that a banded edge of the outline runs along. */
function bandedFaces(points: Point[], [u, w]: [Axis, Axis]): Face[] {
  const box = bounds(points);
  const faces: [Face, (p: Point) => boolean][] = [
    [`-${u}`, (p) => Math.abs(p.u - box.u[0]) < 1e-6],
    [`+${u}`, (p) => Math.abs(p.u - box.u[1]) < 1e-6],
    [`-${w}`, (p) => Math.abs(p.w - box.w[0]) < 1e-6],
    [`+${w}`, (p) => Math.abs(p.w - box.w[1]) < 1e-6],
  ];
  return faces
    .filter(([, on]) =>
      points.some((p, i) => p.band && on(p) && on(points[(i + 1) % points.length]!)),
    )
    .map(([face]) => face);
}

/**
 * Construction with a plinth: the outer sides run from the underside to the top,
 * or on down to the floor with a plinth board between them and no legs, and the
 * top and bottom fit between them. Editing goes on as before from the underside.
 */
function onPlinth(boards: Board[], params: CustomParams) {
  const { W, T, legs } = params;
  const { H } = bodyOf(params);
  const floor = sidesToFloor(params);
  const outer = boards.filter(
    ({ role, position: p, size: s, points, tilt }) =>
      role === 'side' &&
      (Math.abs(p.x) < 0.5 || Math.abs(p.x + s.x - W) < 0.5) &&
      // Starting at the underside, or standing on the bottom.
      p.y < T + 0.5 &&
      !points &&
      !tilt,
  );
  for (const side of outer) {
    const reaches = side.position.y + side.size.y;
    const top = reaches > H - T - 0.5 ? H : reaches;
    const from = floor ? -legs : 0;
    side.position = { ...side.position, y: from };
    side.size = { ...side.size, y: top - from };
  }
  for (const board of boards) {
    if (!['bottom', 'top', 'rail'].includes(board.role) || board.points || board.tilt) continue;
    for (const side of outer) {
      const [from, to] = [board.position.x, board.position.x + board.size.x];
      const [left, right] = [side.position.x, side.position.x + side.size.x];
      // One that ran under or over a side now ends against it.
      if (from < right - 0.5 && to > left + 0.5) {
        const start = left < W / 2 ? right : from;
        const end = left < W / 2 ? to : left;
        board.position = { ...board.position, x: start };
        board.size = { ...board.size, x: end - start };
      }
    }
  }
  if (floor) boards.push(ownPlinth(params));
}

/**
 * Boards that can be worked out, and what is wrong with the others. `rects` is
 * where each board's axes put it; a shaped board takes up part of that.
 */
export function buildCustom(
  params: CustomParams,
  custom: CustomBoard[],
): { boards: Board[]; errors: CustomError[]; rects: Map<string, Rect> } {
  const errors: CustomError[] = (['W', 'H', 'D', ...Object.values(THICKNESS_OF)] as const)
    .filter((field) => !(bodyOf(params)[field] > 0))
    .map((field) => ({ field, reason: 'positive' }));
  const rects = new Map<string, Rect>();
  if (errors.length > 0) return { boards: [], errors, rects };

  const byId = new Map(custom.map((b) => [b.id, b]));
  const done = new Map<string, [number, number]>();
  const visiting = new Set<string>();

  /** Where a board starts and ends on one axis. */
  const extent = (board: CustomBoard, axis: Axis): [number, number] => {
    const key = `${board.id}:${axis}`;
    const known = done.get(key);
    if (known) return known;
    const fail = (reason: CustomReason) => new Failure({ reason, board: board.id, axis });
    if (visiting.has(key)) throw fail('cycle');
    visiting.add(key);
    try {
      const value = (ref: Ref): number => {
        if (ref.to === null && ref.stack) {
          const { low, high, index, edge } = ref.stack;
          const space = spacesBetween(ref.stack, value(low), value(high), params)[index];
          if (!space) throw fail('missing');
          return space[edge] + ref.offset;
        }
        if (ref.to === null) return ref.at * bodyOf(params)[SIZE_OF[axis]] + ref.offset;
        const other = byId.get(ref.to);
        if (!other) throw fail('missing');
        return extent(other, axis)[ref.side === 'min' ? 0 : 1] + ref.offset;
      };
      const placing = board.axes[axis];
      let result: [number, number];
      if ('at' in placing) {
        const face = value(placing.at);
        // A bought drawer says its own; a board drawer may be thinner than the body.
        const thickness =
          board.thickness ??
          (board.drawer && board.material === 'carcass' && params.Td > 0
            ? params.Td
            : params[THICKNESS_OF[board.material]]);
        result = placing.grow === 'plus' ? [face, face + thickness] : [face - thickness, face];
      } else if (!isLength(placing.from)) {
        const start = value(placing.from);
        result = [start, isLength(placing.to) ? start + placing.to.length : value(placing.to)];
      } else if (!isLength(placing.to)) {
        const end = value(placing.to);
        result = [end - placing.from.length, end];
      } else throw fail('missing');
      if (!(result[1] - result[0] > 1e-9)) throw fail('noRoom');
      done.set(key, result);
      return result;
    } finally {
      visiting.delete(key);
    }
  };

  const boards: Board[] = [];
  for (const board of custom) {
    try {
      const rect = Object.fromEntries(AXES.map((axis) => [axis, extent(board, axis)])) as Rect;
      rects.set(board.id, rect);
      const { axes: _, outline, thickness: __, ...rest } = board;
      const placed: Rect = { ...rect };
      let shaped: { points: Point[]; banded: Face[] } | undefined;
      if (outline) {
        const plane = planeAxes(board.thicknessAxis);
        const [u, w] = plane;
        const points = resolveOutline(outline, rect[u], rect[w]);
        if (validOutline(points, rect[u], rect[w])) {
          const box = bounds(points);
          placed[u] = box.u;
          placed[w] = box.w;
          shaped = { points, banded: bandedFaces(points, plane) };
        } else {
          // Shown as its rectangle, so that it can still be seen and repaired.
          errors.push({ reason: 'outline', board: board.id });
        }
      }
      boards.push({
        ...rest,
        ...shaped,
        position: { x: placed.x[0], y: placed.y[0], z: placed.z[0] },
        size: {
          x: placed.x[1] - placed.x[0],
          y: placed.y[1] - placed.y[0],
          z: placed.z[1] - placed.z[0],
        },
      });
    } catch (error) {
      if (!(error instanceof Failure)) throw error;
      errors.push({ ...error.error, board: board.id });
    }
  }
  if (params.legs > 0) onPlinth(boards, params);
  // A drawer behind a door stands back from it, whole.
  const back = params.innerSetback ?? 0;
  const placed = boards.map((board) =>
    board.inner && board.drawer && back > 0
      ? { ...board, position: { ...board.position, z: board.position.z - back } }
      : board,
  );
  return { boards: placed, errors, rects };
}

export { overlaps };

export const ORIENTATIONS: Record<Axis, { role: BoardRole; grain: Axis }> = {
  x: { role: 'side', grain: 'y' },
  y: { role: 'shelf', grain: 'x' },
  z: { role: 'panel', grain: 'y' },
};

/** A new board filling the box: a side at the left, a shelf at half height, or a front panel. */
export function newBoard(id: string, thicknessAxis: Axis): CustomBoard {
  const full = (): Placing => ({ from: atBox(0), to: atBox(1) });
  const axes = { x: full(), y: full(), z: full() };
  axes[thicknessAxis] =
    thicknessAxis === 'x'
      ? { at: atBox(0), grow: 'plus' }
      : thicknessAxis === 'y'
        ? { at: atBox(0.5), grow: 'plus' }
        : { at: atBox(1), grow: 'minus' };
  const { role, grain } = ORIENTATIONS[thicknessAxis];
  return {
    id,
    role,
    material: 'carcass',
    thicknessAxis,
    grainAxis: grain,
    banded: thicknessAxis === 'z' ? [] : ['+z'],
    axes,
  };
}

const shared = (a: [number, number], b: [number, number]) =>
  Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 1e-6;

/** Narrows a new shelf to the widest bay between the uprights standing at its height. */
export function fitShelf(
  params: CustomParams,
  custom: CustomBoard[],
  shelf: CustomBoard,
): CustomBoard {
  const { boards } = buildCustom(params, [...custom, shelf]);
  const own = boards.find((b) => b.id === shelf.id);
  if (!own) return shelf;
  const sides = boards
    .filter(
      (b) =>
        b.thicknessAxis === 'x' &&
        !b.tilt &&
        !b.drawer &&
        shared(
          [b.position.y, b.position.y + b.size.y],
          [own.position.y, own.position.y + own.size.y],
        ),
    )
    .sort((a, b) => a.position.x - b.position.x);

  let from = atBox(0);
  let start = 0;
  let best = { width: 0, from, to: atBox(1) };
  const bay = (end: number, to: Ref) => {
    if (end - start > best.width) best = { width: end - start, from, to };
  };
  for (const side of sides) {
    bay(side.position.x, atFace(side.id, 'min'));
    if (side.position.x + side.size.x > start) {
      start = side.position.x + side.size.x;
      from = atFace(side.id, 'max');
    }
  }
  bay(params.W, atBox(1));
  if (best.width <= 0) return shelf;
  return { ...shelf, axes: { ...shelf.axes, x: { from: best.from, to: best.to } } };
}

/** Stops others measuring from a board on the given axes; they keep their place. */
export function freeFrom(
  params: CustomParams,
  custom: CustomBoard[],
  id: string,
  on: Axis[],
): CustomBoard[] {
  const gone = buildCustom(params, custom).boards.find((b) => b.id === id);
  return custom.map((board) => {
    if (board.id === id) return board;
    const axes = { ...board.axes };
    for (const axis of on) {
      const free = <E extends End>(end: E): E | Ref => {
        if (isLength(end)) return end;
        if (end.to === null && end.stack) {
          const { low, high } = end.stack;
          const stack = { ...end.stack, low: free<Ref>(low), high: free<Ref>(high) };
          return { ...end, stack };
        }
        if (end.to !== id) return end;
        const face = gone ? gone.position[axis] + (end.side === 'max' ? gone.size[axis] : 0) : 0;
        return atBox(0, face + end.offset);
      };
      const placing = axes[axis];
      axes[axis] =
        'at' in placing
          ? { ...placing, at: free(placing.at) as Ref }
          : { from: free(placing.from), to: free(placing.to) };
    }
    return { ...board, axes };
  });
}

/** Boards that referred to the removed one keep their place, now measured from the box. */
export function removeBoard(
  params: CustomParams,
  custom: CustomBoard[],
  id: string,
): CustomBoard[] {
  return freeFrom(params, custom, id, AXES).filter((b) => b.id !== id);
}

/**
 * The carcass template written out as boards that refer to each other, so that the
 * result still follows the box size and board thicknesses.
 */
export function carcassBoards(p: CarcassParams): CustomBoard[] {
  const rear = p.D - carcassDepth(p);
  const sidesThrough = p.joint === 'sidesThrough' || p.legs > 0;
  const topId = p.topStyle === 'rails' ? 'rail-front' : 'top';
  const result: CustomBoard[] = [];
  const add = (
    id: string,
    role: BoardRole,
    thicknessAxis: Axis,
    grainAxis: Axis,
    banded: Face[],
    axes: Record<Axis, Placing>,
    material: MaterialSlot = 'carcass',
  ) => result.push({ id, role, material, thicknessAxis, grainAxis, banded, axes });
  const span = (from: End, to: End): Placing => ({ from, to });
  const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });

  const depth = span(atBox(0, rear), atBox(1));
  const joint = splitAt(p);
  const sideLow = sidesThrough ? atBox(0) : atFace('bottom', 'max');
  const sideHigh = sidesThrough ? atBox(1) : atFace(topId, 'min');
  // The sides in one piece, or cut at the joint of two bodies.
  const sideBodies =
    joint === null
      ? [{ suffix: '', y: span(sideLow, sideHigh) }]
      : [
          { suffix: '', y: span(sideLow, sidesThrough ? atBox(0, joint) : atFace('top-lower', 'min')) },
          {
            suffix: '-upper',
            y: span(sidesThrough ? atBox(0, joint) : atFace('bottom-upper', 'max'), sideHigh),
          },
        ];
  for (const body of sideBodies) {
    add(`side-left${body.suffix}`, 'side', 'x', 'y', ['+z'], { x: at(atBox(0)), y: body.y, z: depth });
    add(`side-right${body.suffix}`, 'side', 'x', 'y', ['+z'], {
      x: at(atBox(1), 'minus'),
      y: body.y,
      z: depth,
    });
  }

  const between = (clearance: number) =>
    span(atFace('side-left', 'max', clearance), atFace('side-right', 'min', -clearance));
  const flatX = sidesThrough ? between(0) : span(atBox(0), atBox(1));
  add('bottom', 'bottom', 'y', 'x', ['+z'], { x: flatX, y: at(atBox(0)), z: depth });
  if (joint !== null) {
    add('top-lower', 'top', 'y', 'x', ['+z'], { x: flatX, y: at(atBox(0, joint), 'minus'), z: depth });
    add('bottom-upper', 'bottom', 'y', 'x', ['+z'], { x: flatX, y: at(atBox(0, joint)), z: depth });
  }
  const top = at(atBox(1), 'minus');
  if (p.topStyle === 'panel') {
    add('top', 'top', 'y', 'x', ['+z'], { x: flatX, y: top, z: depth });
  } else {
    const rail = { length: p.railDepth };
    add('rail-front', 'rail', 'y', 'x', ['+z'], { x: flatX, y: top, z: span(rail, atBox(1)) });
    add('rail-rear', 'rail', 'y', 'x', [], { x: flatX, y: top, z: span(atBox(0, rear), rail) });
  }

  const shelfRear = p.back === 'none' ? atBox(0) : atFace('back', 'max');
  // Evenly spaced between the bottom and the top of each body, as the template has them.
  const shelfBodies =
    joint === null
      ? [{ suffix: '', low: atFace('bottom', 'max'), high: atFace(topId, 'min') }]
      : [
          { suffix: '', low: atFace('bottom', 'max'), high: atFace('top-lower', 'min') },
          { suffix: '-upper', low: atFace('bottom-upper', 'max'), high: atFace(topId, 'min') },
        ];
  for (const body of shelfBodies) {
    const stack = {
      id: `shelves${body.suffix}`,
      low: body.low,
      high: body.high,
      spaces: Array<number | null>(p.shelves + 1).fill(null),
      gap: 'T' as const,
      edge: 'to' as const,
    };
    for (let i = 0; i < p.shelves; i++) {
      add(`shelf${body.suffix}-${i + 1}`, 'shelf', 'y', 'x', ['+z'], {
        x: between(p.shelfType === 'adjustable' ? p.shelfClearance : 0),
        y: at(stackRef({ ...stack, index: i })),
        z: span(shelfRear, atBox(1, -shelfStandsBack(p))),
      });
      if (p.shelfType === 'adjustable') result.at(-1)!.removable = true;
    }
  }

  if (p.back === 'overlay') {
    const inset = span(atBox(0, p.backMargin), atBox(1, -p.backMargin));
    const pieces =
      joint === null
        ? [{ suffix: '', y: inset }]
        : [
            { suffix: '', y: span(atBox(0, p.backMargin), atBox(0, joint)) },
            { suffix: '-upper', y: span(atBox(0, joint), atBox(1, -p.backMargin)) },
          ];
    for (const piece of pieces) {
      add(`back${piece.suffix}`, 'back', 'z', 'y', [], { x: inset, y: piece.y, z: at(atBox(0)) }, 'back');
    }
  } else if (p.back === 'groove' || p.back === 'rebate') {
    const into = (p.back === 'groove' ? p.grooveDepth : p.rebateWidth) - p.backClearance / 2;
    const pieces =
      joint === null
        ? [{ suffix: '', y: span(atFace('bottom', 'max', -into), atFace(topId, 'min', into)) }]
        : [
            { suffix: '', y: span(atFace('bottom', 'max', -into), atFace('top-lower', 'min', into)) },
            { suffix: '-upper', y: span(atFace('bottom-upper', 'max', -into), atFace(topId, 'min', into)) },
          ];
    for (const piece of pieces) {
      add(
        `back${piece.suffix}`,
        'back',
        'z',
        'y',
        [],
        {
          x: span(atFace('side-left', 'max', -into), atFace('side-right', 'min', into)),
          y: piece.y,
          z: at(atBox(0, p.back === 'groove' ? p.grooveOffset : 0)),
        },
        'back',
      );
    }
  }

  const inset = p.doorMount === 'inset';
  const whole = inset
    ? span(atFace('bottom', 'max', p.reveal), atFace(topId, 'min', -p.reveal))
    : span(atBox(0, p.reveal), atBox(1, -p.reveal));
  // With two bodies each has its own doors, the gap between them across the joint.
  const heights =
    joint === null
      ? [{ suffix: '', y: whole }]
      : inset
        ? [
            { suffix: '', y: span(atFace('bottom', 'max', p.reveal), atFace('top-lower', 'min', -p.reveal)) },
            {
              suffix: '-upper',
              y: span(atFace('bottom-upper', 'max', p.reveal), atFace(topId, 'min', -p.reveal)),
            },
          ]
        : [
            { suffix: '', y: span(atBox(0, p.reveal), atFace('top-lower', 'max', -p.doorGap / 2)) },
            { suffix: '-upper', y: span(atFace('bottom-upper', 'min', p.doorGap / 2), atBox(1, -p.reveal)) },
          ];
  const height = whole;
  const front = at(atBox(1), inset ? 'minus' : 'plus');
  const round: Face[] = ['-x', '+x', '-y', '+y'];
  let left = inset ? atFace('side-left', 'max', p.reveal) : atBox(0, p.reveal);
  let right = inset ? atFace('side-right', 'min', -p.reveal) : atBox(1, -p.reveal);
  // Where the doors start and end, for sharing the opening between two.
  let start = (inset ? p.T : 0) + p.reveal;
  let stop = p.W - start;

  if (p.blind !== 'none') {
    const onLeft = p.blind === 'left';
    const free = onLeft ? atBox(0, p.blindWidth) : atBox(1, -p.blindWidth);
    const outer = onLeft ? left : right;
    if (blindBehind(p)) {
      const side = onLeft ? atFace('side-left', 'max') : atFace('side-right', 'min');
      add('blind', 'blind', 'z', 'y', [onLeft ? '+x' : '-x'], {
        x: onLeft ? span(side, free) : span(free, side),
        y: span(atFace('bottom', 'max'), atFace(topId, 'min')),
        z: at(atBox(1), 'minus'),
      });
    } else {
      add(
        'blind',
        'blind',
        'z',
        'y',
        round,
        { x: onLeft ? span(outer, free) : span(free, outer), y: height, z: front },
        'front',
      );
    }
    // Measured from the blind front, so that moving it takes the door along.
    const gap = doorFromBlind(p) - p.blindWidth;
    if (onLeft) {
      left = atFace('blind', 'max', gap);
      start = doorFromBlind(p);
    } else {
      right = atFace('blind', 'min', -gap);
      stop = p.W - doorFromBlind(p);
    }
  }

  const middle = (start + stop) / 2 - p.W / 2;
  for (const row of heights) {
    for (let i = 0; i < p.doors; i++) {
      add(
        `door${row.suffix}-${i + 1}`,
        'door',
        'z',
        'y',
        round,
        {
          x: span(
            i === 0 ? left : atBox(0.5, middle + p.doorGap / 2),
            i === p.doors - 1 ? right : atBox(0.5, middle - p.doorGap / 2),
          ),
          y: row.y,
          z: front,
        },
        'front',
      );
    }
  }
  return result;
}
