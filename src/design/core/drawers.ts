// Drawers in a compartment (docs/PRD-designer.md section 8). Pure.
//
// Either a box of carcass board on side mounted ball-bearing runners with a thin
// bottom fixed underneath, or Blum MERIVOBOX metal sides with a wooden base and
// back. Both behind an overlaid front.
import { FACTORY_CABINET, type Axis, type BoardRole, type Face, type MaterialSlot } from './cabinet';
import { MERIVOBOX, merivoboxName, type MerivoboxHeight } from './blum';
import { doorEdge, doorsOn, placed, shelvesIn, type Compartment } from './compartments';
import { drawersIn } from './openings';
import { withInnerFront, type InnerFront } from './innerFront';
import {
  atBox,
  atFace,
  buildCustom,
  type CustomBoard,
  type CustomParams,
  type Placing,
  type Ref,
} from './custom';

// The only place drawer construction numbers live. Not yet confirmed by a workshop.
export const DRAWER = {
  /** Taken by a runner between the box and each side of the compartment. */
  runner: 13,
  /** Under the box, from the bottom of its front or of the compartment. */
  below: 15,
  /** Over the box. */
  above: 25,
  /** Kept free behind the longest runner. */
  behind: 10,
  /** Runner lengths on sale. */
  lengths: [250, 300, 350, 400, 450, 500, 550, 600],
  /** Smallest box worth making, inside width and side height. */
  minWidth: 80,
  minHeight: 50,
};

export type DrawerSystem = 'board' | MerivoboxHeight;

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
  system: DrawerSystem = 'board',
  innerChoice?: boolean,
  /** For an internal MERIVOBOX E: a cross rail or a full front. */
  front: InnerFront = 'rail',
): CustomBoard[] {
  const { boards } = buildCustom(params, custom);
  const there = new Set(drawersIn(boards, field));
  const without = () => custom.filter((b) => !(b.drawer && there.has(b.drawer)));
  if (count === 0) return there.size > 0 ? without() : custom;
  const { T, Tb } = params;
  const gap = FACTORY_CABINET.doorGap;
  const back = custom.find((b) => b.role === 'back' && !b.tilt);
  const rear = boards.find((b) => b.id === back?.id);
  const metal = system === 'board' ? null : MERIVOBOX.heights[system];
  const inside = params.D - (rear ? rear.position.z + rear.size.z : 0);
  const free = inside - (metal ? MERIVOBOX.depthMore : DRAWER.behind);
  const length = (metal ? metal.lengths : DRAWER.lengths).filter((l) => l <= free).at(-1);
  const opening = field.right.at - field.left.at;
  const inner = metal ? opening - MERIVOBOX.widthLess : opening - 2 * DRAWER.runner - 2 * T;
  if (length === undefined || inner < DRAWER.minWidth) return custom;
  const over = new Set(doorsOn(boards, field));
  const doors = boards.filter((b) => b.role === 'door' && over.has(b.id)).map((b) => b.id);
  const hidden = innerChoice ?? doors.length > 0;
  // MERIVOBOX has no inner drawer of height N.
  if (hidden && system === 'N') return custom;

  // Where the outermost fronts start and stop, as for a door.
  const edges = (['left', 'right', 'bottom', 'top'] as const).map((side) =>
    doorEdge(boards, field, side),
  ) as [Ref, Ref, Ref, Ref];
  const [left, right, bottom, top] = edges;
  const value = (ref: Ref, axis: Axis) => {
    const size = axis === 'x' ? params.W : params.H;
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
    // Under the box, and the room it has between the bottom and the top of its front.
    const floor = Math.max(from, field.bottom.at);
    const ceiling = Math.min(to, field.top.at);
    const under = Math.ceil(floor + DRAWER.below);
    // For a board box: its wall height. For MERIVOBOX: what is left over its need.
    const room = metal ? ceiling - floor - metal.space : ceiling - DRAWER.above - under - Tb;
    return { from, to, under, room };
  });
  // The boxes are all alike, as high as the tightest of them allows.
  const boxHeight = Math.floor(Math.min(...fronts.map((f) => f.room)) + 1e-6);
  if (!(boxHeight >= (metal ? 0 : DRAWER.minHeight))) return custom;

  const result: CustomBoard[] = [];
  for (const [i, { from, to, under }] of fronts.entries()) {

    const drawer = newId();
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
        ...(hidden && { inner: true }),
        ...extra,
      });
      return id;
    };
    const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });
    // Neighbours measure from the line between them, so the gap stays as it is.
    const lower = (value: number) => placed(params, 'y', value, from - gap / 2);
    const upper = (value: number) => placed(params, 'y', value, to + gap / 2);
    // The runner length is what is on sale, so it does not stretch with the box.
    const depth: Placing = { from: { length }, to: atBox(1) };
    const walls: Placing = { from: lower(under + Tb), to: upper(under + Tb + boxHeight) };
    const face = (side: 'left' | 'right', inset: number): Ref => {
      const { board } = field[side];
      const inward = side === 'left' ? inset : -inset;
      if (!board) return atBox(side === 'left' ? 0 : 1, inward);
      return atFace(board.id, side === 'left' ? 'max' : 'min', inward);
    };
    if (system !== 'board') {
      const { thickness, widthLess, baseLess } = MERIVOBOX;
      const { back: backHeight, side } = MERIVOBOX.heights[system];
      const width: Placing = {
        from: face('left', widthLess / 2),
        to: face('right', widthLess / 2),
      };
      // Where they sit is for the picture only; the sizes are what gets cut.
      const base = lower(under);
      const high = (by: number): Placing => ({ from: base, to: { length: by } });
      const own = { thickness };
      add(
        'drawerBottom',
        'y',
        'x',
        [],
        { x: width, y: at(base), z: { from: { length: length - baseLess }, to: atBox(1) } },
        'carcass',
        own,
      );
      add(
        'drawerBack',
        'z',
        'x',
        ['+y'],
        { x: width, y: high(backHeight), z: at(atBox(1, -(length - baseLess)), 'minus') },
        'carcass',
        own,
      );
      // The metal sides, one drawn each side of the base.
      for (const hand of ['left', 'right'] as const) {
        add(
          'drawerSide',
          'x',
          'z',
          [],
          {
            x: at(face(hand, widthLess / 2 - 12), hand === 'left' ? 'plus' : 'minus'),
            y: high(side),
            z: { from: { length }, to: atBox(1) },
          },
          'carcass',
          { thickness: 12, hardware: true, name: merivoboxName(system, length) },
        );
      }
    } else {
      const beside = {
        from: atFace(field.left.board?.id ?? '', 'max', DRAWER.runner),
        to: atFace(field.right.board?.id ?? '', 'min', -DRAWER.runner),
      };
      const outerLeft: Ref = field.left.board ? beside.from : atBox(0, DRAWER.runner);
      const outerRight: Ref = field.right.board ? beside.to : atBox(1, -DRAWER.runner);

      const sideLeft = add('drawerSide', 'x', 'z', ['+y'], {
        x: at(outerLeft),
        y: walls,
        z: depth,
      });
      const sideRight = add('drawerSide', 'x', 'z', ['+y'], {
        x: at(outerRight, 'minus'),
        y: walls,
        z: depth,
      });
      const between: Placing = {
        from: atFace(sideLeft, 'max'),
        to: atFace(sideRight, 'min'),
      };
      add('drawerEnd', 'z', 'x', ['+y'], { x: between, y: walls, z: at(atBox(1), 'minus') });
      add('drawerEnd', 'z', 'x', ['+y'], { x: between, y: walls, z: at(atBox(1, -length)) });
      add(
        'drawerBottom',
        'y',
        'x',
        [],
        { x: { from: outerLeft, to: outerRight }, y: at(lower(under)), z: depth },
        'back',
      );
    }
    if (!hidden)
      add(
        'drawerFront',
        'z',
        'y',
        ['-x', '+x', '-y', '+y'],
        {
          x: { from: left, to: right },
          y: { from: i === 0 ? foot : lower(from), to: i === count - 1 ? top : upper(to) },
          z: at(atBox(1)),
        },
        'front',
      );
  }
  const gone = new Set(hidden ? [] : doors);
  for (const id of shelvesIn(boards, field)) gone.add(id);
  const drawersAdded = [...new Set(result.map((b) => b.drawer!))];
  const finished =
    hidden && system !== 'board'
      ? drawersAdded.reduce((list, id) => withInnerFront(list, id, system, front, newId), result)
      : result;
  return [...without().filter((b) => !gone.has(b.id)), ...finished];
}
