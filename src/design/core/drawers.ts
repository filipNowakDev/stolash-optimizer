// Drawers in a compartment (docs/PRD-designer.md section 8). Pure.
//
// This lays out the drawers and their board fronts; what a drawer is made of is
// its type's business (drawerTypes.ts).
import type { Axis, Board, BoardRole, Face, MaterialSlot } from './cabinet';
import { doorEdge, doorsOn, shelvesIn, type Compartment } from './compartments';
import { loosened, spacesBetween, stackOf, stackRef, type Stack } from './stack';
import { bodyOf } from './cabinet';
import {
  atBox,
  atFace,
  buildCustom,
  type CustomBoard,
  type CustomParams,
  type Placing,
  type Ref,
} from './custom';
import { drawerType, typeOfDrawer, type InnerFront } from './drawerTypes';
import { blindsOver } from './fixedFront';
import { drawersIn } from './openings';

const round = (value: number) => Math.round(value * 1000) / 1000;

/** The narrowest board worth making in a drawer. */
const MIN_WIDTH = 80;

/** One drawer of a filling. */
export interface DrawerSize {
  /**
   * The height of its front, or of its share inside, held when the compartment
   * changes; null for an equal share of what the held ones leave.
   */
  height: number | null;
  type: string;
}

/**
 * Where the drawers' shares start and stop. Outer fronts lap over the boards
 * round the compartment as a door does; behind a door there are only the drawers,
 * which share the clear space inside.
 *
 * A drawer sits a little above the start of its share, and the one below gets
 * that room. The top one has only the board over it, so behind a door the shares
 * stop short of that board by as much (`topType`) and all end up with the same.
 */
function shareEdges(
  params: CustomParams,
  boards: Board[],
  field: Compartment,
  topType: string | null,
) {
  const inside = topType !== null;
  const short = inside ? drawerType(topType).below + params.doorGap : 0;
  const refs = (['left', 'right', 'bottom', 'top'] as const).map((side) => {
    if (!inside) return doorEdge(params, boards, field, side);
    const { board } = field[side];
    const low = side === 'left' || side === 'bottom';
    const offset = side === 'top' ? -short : 0;
    return board ? atFace(board.id, low ? 'max' : 'min', offset) : atBox(low ? 0 : 1, offset);
  }) as [Ref, Ref, Ref, Ref];
  const value = (ref: Ref, axis: Axis) => {
    const size = axis === 'x' ? params.W : bodyOf(params).H;
    if (ref.to === null) return ref.at * size + ref.offset;
    const board = boards.find((b) => b.id === ref.to)!;
    return board.position[axis] + (ref.side === 'max' ? board.size[axis] : 0) + ref.offset;
  };
  return { refs, low: value(refs[2], 'y'), high: value(refs[3], 'y') };
}

/** A drawer as it stands: `height` as measured, `held` when it was set by hand. */
export interface Drawer {
  type: string;
  height: number;
  held: boolean;
}

/**
 * The drawers in a compartment, from the bottom up, and the height their fronts
 * and the gaps between them have to add up to.
 */
export function drawerLayout(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
): { height: number; drawers: Drawer[] } {
  const { boards } = buildCustom(params, custom);
  const found = drawersIn(boards, field)
    .map((id) => {
      const own = boards.filter((b) => b.drawer === id);
      return {
        type: typeOfDrawer(custom, id).id,
        // The base is the lowest board; metal sides reach under it.
        under: Math.min(...own.filter((b) => !b.item && !b.hardware).map((b) => b.position.y)),
        front: own.find((b) => b.role === 'drawerFront'),
        stack: stackIn(custom.filter((b) => b.drawer === id)),
      };
    })
    .sort((a, b) => a.under - b.under);
  const behindDoor = found.length > 0 && found.every((f) => !f.front);
  const { low, high } = shareEdges(params, boards, field, behindDoor ? found.at(-1)!.type : null);
  /** Without a front of its own, where a drawer's share starts is told by the drawer. */
  const start = (i: number) =>
    i === 0 ? low : found[i]!.under - drawerType(found[i]!.type).below;
  const drawers = found.map(({ type, front, stack }, i) => {
    const held = stack?.spaces[stack.index] ?? null;
    // Boxes saved before drawers were stacked only have what can be measured.
    const measured = front
      ? front.size.y
      : stack
        ? spacesBetween(stack, low, high, params)[stack.index]!
        : null;
    const height =
      held ??
      (typeof measured === 'number'
        ? measured
        : measured
          ? measured.to - measured.from
          : Math.round((i < found.length - 1 ? start(i + 1) - params.doorGap : high) - start(i)));
    return { type, height, held: held !== null };
  });
  return { height: high - low, drawers };
}

/** The place in a stack that a drawer's boards are measured from. */
function stackIn(boards: CustomBoard[]): Stack | undefined {
  for (const { axes } of boards) {
    const { y } = axes;
    const ends = 'at' in y ? [y.at] : [y.from, y.to];
    for (const end of ends) if (!('length' in end) && stackOf(end)) return stackOf(end);
  }
}

/**
 * `count` drawers filling a compartment, in place of drawers there; nought takes
 * them out. Inner drawers have no fronts of their own; unsaid, they are inner
 * behind a door. Outer ones take the place of the door. `sizes`, from the bottom
 * up, gives each drawer its own kind, and a height of its own or an equal share. Returns the boards unchanged when they do not fit.
 */
export function addDrawers(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  count: number,
  newId: () => string,
  typeId = 'board',
  innerChoice?: boolean,
  front: InnerFront = 'rail',
  sizes?: DrawerSize[],
): CustomBoard[] {
  const { boards } = buildCustom(params, custom);
  const there = new Set(drawersIn(boards, field));
  const without = () => custom.filter((b) => !(b.drawer && there.has(b.drawer)));
  if (count === 0) return there.size > 0 ? without() : custom;
  if (sizes && sizes.length !== count) return custom;
  const types = Array.from({ length: count }, (_, i) => drawerType(sizes?.[i]!.type ?? typeId));
  const gap = params.doorGap;
  const back = custom.find((b) => b.role === 'back' && !b.tilt);
  const rear = boards.find((b) => b.id === back?.id);
  const inside = params.D - (rear ? rear.position.z + rear.size.z : 0);
  const opening = field.right.at - field.left.at;
  if (types.some((type) => type.narrowest(opening, params) < MIN_WIDTH)) return custom;
  const over = new Set(doorsOn(boards, field));
  const doors = boards.filter((b) => b.role === 'door' && over.has(b.id)).map((b) => b.id);
  const hidden = innerChoice ?? doors.length > 0;
  // One behind a door stands back, so there is that much less depth for its runner.
  const deep = inside - (hidden ? (params.innerSetback ?? 0) : 0);
  const lengths = types.map((type) =>
    type.lengths.filter((l) => l <= deep - type.behind - (hidden ? (type.innerBehind ?? 0) : 0)).at(-1),
  );
  if (lengths.includes(undefined)) return custom;
  if (hidden && types.some((type) => !type.internal)) return custom;
  // Nothing pulls out past a front that stays shut.
  const inField = { left: field.left.at, right: field.right.at, bottom: field.bottom.at, top: field.top.at };
  if (blindsOver(boards, inField).length > 0) return custom;

  const { refs, low: edge, high: end } = shareEdges(
    params,
    boards,
    field,
    hidden ? types.at(-1)!.id : null,
  );
  const [left, right, bottom, top] = refs;
  let spaces = sizes?.map((size) => size.height) ?? Array<number | null>(count).fill(null);
  if (!spaces.includes(null)) {
    // Typed in full, they have to fit; the lowest then takes up later changes.
    const sum = spaces.reduce<number>((all, h) => all + h!, (count - 1) * gap);
    if (Math.abs(end - edge - sum) > 1) return custom;
    spaces = loosened(spaces, 0);
  }
  const shares = spacesBetween({ spaces, gap: 'doorGap' }, edge, end, params);
  if (shares.some(({ from, to }) => !(to - from > 0))) return custom;
  const fronts = shares.map(({ from: start, to }, i) => {
    // The drawer keeps to its front and to the compartment.
    const floor = Math.max(start, field.bottom.at);
    // Behind a door the top drawer has all that is left up to the board over it.
    const ceiling = hidden && i === count - 1 ? field.top.at : Math.min(to, field.top.at);
    // The drawer starts a little above whichever is higher.
    const under = Math.ceil(floor + types[i]!.below);
    const room = types[i]!.room(floor, ceiling, under, params, hidden, { opening, length: lengths[i]! });
    return { from: start, to, under, room };
  });
  // Equal drawers are all alike, as high as the tightest of them allows.
  const tightest = Math.min(...fronts.map((f) => f.room));
  const alike = spaces.every((s) => s === null) && new Set(types).size === 1;
  const boxHeights = fronts.map((f) => Math.floor((alike ? tightest : f.room) + 1e-6));
  if (boxHeights.some((h, i) => !(h >= types[i]!.minRoom))) return custom;

  const result: CustomBoard[] = [];
  const added: string[] = [];
  for (const [i, { from, to, under }] of fronts.entries()) {
    const type = types[i]!;
    const length = lengths[i]!;
    const boxHeight = boxHeights[i]!;
    const drawer = newId();
    added.push(drawer);
    const add = (
      role: BoardRole,
      thicknessAxis: Axis,
      grainAxis: Axis,
      banded: Face[],
      axes: Record<Axis, Placing>,
      material: MaterialSlot = 'carcass',
      extra: Partial<CustomBoard> = {},
    ) => {
      const id = newId();
      result.push({
        id,
        role,
        material,
        thicknessAxis,
        grainAxis,
        banded,
        axes,
        drawer,
        drawerType: type.id,
        ...(hidden && { inner: true }),
        ...extra,
      });
      return id;
    };
    // Measured from its own front, which moves with the compartment.
    const stack = { id: added[0]!, low: bottom, high: top, spaces, gap: 'doorGap' as const, index: i };
    const lower = (mm: number) => stackRef({ ...stack, edge: 'from' }, round(mm - from));
    const upper = (mm: number) => stackRef({ ...stack, edge: 'to' }, round(mm - to));
    const side = (hand: 'left' | 'right', inset: number): Ref => {
      const { board } = field[hand];
      const inward = hand === 'left' ? inset : -inset;
      if (!board) return atBox(hand === 'left' ? 0 : 1, inward);
      return atFace(board.id, hand === 'left' ? 'max' : 'min', inward);
    };
    type.build({ params, length, internal: hidden, opening, under, boxHeight, lower, upper, side, add });
    if (!hidden)
      add(
        'drawerFront',
        'z',
        'y',
        ['-x', '+x', '-y', '+y'],
        {
          x: { from: left, to: right },
          y: { from: lower(from), to: upper(to) },
          z: { at: atBox(1), grow: 'plus' },
        },
        'front',
      );
  }
  const gone = new Set(hidden ? [] : doors);
  for (const id of shelvesIn(boards, field)) gone.add(id);
  const finished = hidden
    ? added.reduce(
        (list, id, i) => types[i]!.finishInternal?.(list, id, front, newId) ?? list,
        result,
      )
    : result;
  // Listed from the top, as the interface numbers them.
  const listed = [...added].reverse().flatMap((drawer) => finished.filter((b) => b.drawer === drawer));
  return [...without().filter((b) => !gone.has(b.id)), ...listed];
}
