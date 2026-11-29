// Drawers in a compartment (docs/PRD-designer.md section 8). Pure.
//
// This lays out the drawers and their board fronts; what a drawer is made of is
// its type's business (drawerTypes.ts).
import type { Axis, Board, BoardRole, Face, MaterialSlot } from './cabinet';
import { doorEdge, doorsOn, placed, shelvesIn, type Compartment } from './compartments';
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

/** The narrowest board worth making in a drawer. */
const MIN_WIDTH = 80;

/** One drawer of a filling: the height of its front, or of its share inside. */
export interface DrawerSize {
  height: number;
  type: string;
}

/** Where the outermost fronts of a compartment start and stop, as for a door. */
function frontEdges(params: CustomParams, boards: Board[], field: Compartment) {
  const refs = (['left', 'right', 'bottom', 'top'] as const).map((side) =>
    doorEdge(params, boards, field, side),
  ) as [Ref, Ref, Ref, Ref];
  const value = (ref: Ref, axis: Axis) => {
    const size = axis === 'x' ? params.W : bodyOf(params).H;
    if (ref.to === null) return ref.at * size + ref.offset;
    const board = boards.find((b) => b.id === ref.to)!;
    return board.position[axis] + (ref.side === 'max' ? board.size[axis] : 0) + ref.offset;
  };
  return { refs, low: value(refs[2], 'y'), high: value(refs[3], 'y') };
}

/** From the bottom of a drawer's share to the lowest point of the drawer. */
const BELOW = 15;

/**
 * The drawers in a compartment, from the bottom up, and the height their fronts
 * and the gaps between them have to add up to.
 */
export function drawerLayout(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
): { height: number; drawers: DrawerSize[] } {
  const { boards } = buildCustom(params, custom);
  const { low, high } = frontEdges(params, boards, field);
  const found = drawersIn(boards, field)
    .map((id) => {
      const own = boards.filter((b) => b.drawer === id);
      return {
        type: typeOfDrawer(custom, id).id,
        under: Math.min(...own.filter((b) => !b.item).map((b) => b.position.y)),
        front: own.find((b) => b.role === 'drawerFront'),
      };
    })
    .sort((a, b) => a.under - b.under);
  /** Without a front of its own, where a drawer's share starts is told by the drawer. */
  const start = (i: number) => (i === 0 ? low : found[i]!.under - BELOW);
  const drawers = found.map(({ type, front }, i) => ({
    type,
    height: front
      ? front.size.y
      : Math.round((i < found.length - 1 ? start(i + 1) - params.doorGap : high) - start(i)),
  }));
  return { height: high - low, drawers };
}

/**
 * `count` drawers filling a compartment, in place of drawers there; nought takes
 * them out. Inner drawers have no fronts of their own; unsaid, they are inner
 * behind a door. Outer ones take the place of the door. `sizes`, from the bottom
 * up, gives each drawer its own height and kind in place of equal ones of one
 * kind. Returns the boards unchanged when they do not fit.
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
  const lengths = types.map((type) => type.lengths.filter((l) => l <= inside - type.behind).at(-1));
  const opening = field.right.at - field.left.at;
  if (lengths.includes(undefined)) return custom;
  if (types.some((type) => type.narrowest(opening, params) < MIN_WIDTH)) return custom;
  const over = new Set(doorsOn(boards, field));
  const doors = boards.filter((b) => b.role === 'door' && over.has(b.id)).map((b) => b.id);
  const hidden = innerChoice ?? doors.length > 0;
  if (hidden && types.some((type) => !type.internal)) return custom;
  // Nothing pulls out past a front that stays shut.
  const inField = { left: field.left.at, right: field.right.at, bottom: field.bottom.at, top: field.top.at };
  if (blindsOver(boards, inField).length > 0) return custom;

  const { refs, low: edge, high: end } = frontEdges(params, boards, field);
  const [left, right, bottom, top] = refs;
  const share = (end - edge - (count - 1) * gap) / count;
  // All fronts alike in half millimetres; what is left over stays under the lowest.
  const height = Math.floor(share * 2 + 1e-6) / 2;
  let spare = (share - height) * count;
  const heights = sizes?.map((size) => size.height) ?? Array<number>(count).fill(height);
  if (sizes) {
    spare = end - edge - (count - 1) * gap - heights.reduce((sum, h) => sum + h, 0);
    // Only the rounding of what was typed may be left over.
    if (heights.some((h) => !(h > 0)) || Math.abs(spare) > 1) return custom;
  }
  const low = edge + spare;
  const foot = { ...bottom, offset: Math.round((bottom.offset + spare) * 1000) / 1000 };

  let from = low;
  const fronts = heights.map((h, i) => {
    const start = from;
    const to = start + h;
    from = to + gap;
    // The drawer keeps to its front and to the compartment.
    const floor = Math.max(start, field.bottom.at);
    const ceiling = Math.min(to, field.top.at);
    // A board box starts a little above whichever is higher.
    const under = Math.ceil(floor + BELOW);
    return { from: start, to, under, room: types[i]!.room(floor, ceiling, under, params) };
  });
  // Equal drawers are all alike, as high as the tightest of them allows.
  const tightest = Math.min(...fronts.map((f) => f.room));
  const boxHeights = fronts.map((f) => Math.floor((sizes ? f.room : tightest) + 1e-6));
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
    // Neighbours measure from the line between them, so the gap stays as it is.
    const lower = (mm: number) => placed(params, 'y', mm, from - gap / 2);
    const upper = (mm: number) => placed(params, 'y', mm, to + gap / 2);
    const side = (hand: 'left' | 'right', inset: number): Ref => {
      const { board } = field[hand];
      const inward = hand === 'left' ? inset : -inset;
      if (!board) return atBox(hand === 'left' ? 0 : 1, inward);
      return atFace(board.id, hand === 'left' ? 'max' : 'min', inward);
    };
    type.build({ params, length, internal: hidden, under, boxHeight, lower, upper, side, add });
    if (!hidden)
      add(
        'drawerFront',
        'z',
        'y',
        ['-x', '+x', '-y', '+y'],
        {
          x: { from: left, to: right },
          y: { from: i === 0 ? foot : lower(from), to: i === count - 1 ? top : upper(to) },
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
  return [...without().filter((b) => !gone.has(b.id)), ...finished];
}
