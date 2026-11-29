// Drawers in a compartment (docs/PRD-designer.md section 8). Pure.
//
// This lays out the drawers and their board fronts; what a drawer is made of is
// its type's business (drawerTypes.ts).
import type { Axis, BoardRole, Face, MaterialSlot } from './cabinet';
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
import { drawerType, type InnerFront } from './drawerTypes';
import { blindsOver } from './fixedFront';
import { drawersIn } from './openings';

/** The narrowest board worth making in a drawer. */
const MIN_WIDTH = 80;

/**
 * `count` drawers filling a compartment, in place of drawers there; nought takes
 * them out. Inner drawers have no fronts of their own; unsaid, they are inner
 * behind a door. Outer ones take the place of the door. Returns the boards
 * unchanged when they do not fit.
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
): CustomBoard[] {
  const { boards } = buildCustom(params, custom);
  const there = new Set(drawersIn(boards, field));
  const without = () => custom.filter((b) => !(b.drawer && there.has(b.drawer)));
  if (count === 0) return there.size > 0 ? without() : custom;
  const type = drawerType(typeId);
  const gap = params.doorGap;
  const back = custom.find((b) => b.role === 'back' && !b.tilt);
  const rear = boards.find((b) => b.id === back?.id);
  const inside = params.D - (rear ? rear.position.z + rear.size.z : 0);
  const length = type.lengths.filter((l) => l <= inside - type.behind).at(-1);
  const opening = field.right.at - field.left.at;
  if (length === undefined || type.narrowest(opening, params) < MIN_WIDTH) return custom;
  const over = new Set(doorsOn(boards, field));
  const doors = boards.filter((b) => b.role === 'door' && over.has(b.id)).map((b) => b.id);
  const hidden = innerChoice ?? doors.length > 0;
  if (hidden && !type.internal) return custom;
  // Nothing pulls out past a front that stays shut.
  const inField = { left: field.left.at, right: field.right.at, bottom: field.bottom.at, top: field.top.at };
  if (blindsOver(boards, inField).length > 0) return custom;

  // Where the outermost fronts start and stop, as for a door.
  const edges = (['left', 'right', 'bottom', 'top'] as const).map((side) =>
    doorEdge(params, boards, field, side),
  ) as [Ref, Ref, Ref, Ref];
  const [left, right, bottom, top] = edges;
  const value = (ref: Ref, axis: Axis) => {
    const size = axis === 'x' ? params.W : bodyOf(params).H;
    if (ref.to === null) return ref.at * size + ref.offset;
    const board = boards.find((b) => b.id === ref.to)!;
    return board.position[axis] + (ref.side === 'max' ? board.size[axis] : 0) + ref.offset;
  };
  const edge = value(bottom, 'y');
  const share = (value(top, 'y') - edge - (count - 1) * gap) / count;
  // All fronts alike in half millimetres; what is left over stays under the lowest.
  const height = Math.floor(share * 2 + 1e-6) / 2;
  const spare = (share - height) * count;
  const low = edge + spare;
  const foot = { ...bottom, offset: Math.round((bottom.offset + spare) * 1000) / 1000 };

  const fronts = Array.from({ length: count }, (_, i) => {
    const from = low + i * (height + gap);
    const to = from + height;
    // The drawer keeps to its front and to the compartment.
    const floor = Math.max(from, field.bottom.at);
    const ceiling = Math.min(to, field.top.at);
    // A board box starts a little above whichever is higher.
    const under = Math.ceil(floor + 15);
    return { from, to, under, room: type.room(floor, ceiling, under, params) };
  });
  // The drawers are all alike, as high as the tightest of them allows.
  const boxHeight = Math.floor(Math.min(...fronts.map((f) => f.room)) + 1e-6);
  if (!(boxHeight >= type.minRoom)) return custom;

  const result: CustomBoard[] = [];
  const added: string[] = [];
  for (const [i, { from, to, under }] of fronts.entries()) {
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
    ? added.reduce((list, id) => type.finishInternal?.(list, id, front, newId) ?? list, result)
    : result;
  return [...without().filter((b) => !gone.has(b.id)), ...finished];
}
