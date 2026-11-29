// What can be picked on the front view, and doors over one or several of them
// (docs/PRD-designer.md section 8). Pure.
//
// A slot is a compartment, or the part of one that a single drawer front covers.
// A door over drawers makes them inner drawers: their own fronts go.
import { FACTORY_CABINET, type Board } from './cabinet';
import {
  compartmentAt,
  deleteBoard,
  doorEdge,
  doorsOn,
  placed,
  type Compartment,
} from './compartments';
import type { MerivoboxHeight } from './blum';
import { withInnerFront } from './innerFront';
import { atBox, buildCustom, type CustomBoard, type CustomParams, type End, type Ref } from './custom';

const GAP = FACTORY_CABINET.doorGap;

export interface Slot {
  field: Compartment;
  /** The drawer whose front was picked. */
  drawer?: string;
  /** How far up and down the slot goes. */
  bottom: number;
  top: number;
}

export const slotKey = ({ field, drawer }: Slot) =>
  [field.left.at, field.right.at, field.bottom.at, field.top.at, drawer ?? ''].join();

/** Drawer fronts over a compartment, from the bottom up. */
const drawerFronts = (boards: Board[], field: Compartment) => {
  const over = new Set(doorsOn(boards, field));
  return boards
    .filter((b) => b.role === 'drawerFront' && over.has(b.id))
    .sort((a, b) => a.position.y - b.position.y);
};

export function slotAt(params: CustomParams, boards: Board[], x: number, y: number): Slot | null {
  const field = compartmentAt(params, boards, x, y);
  if (!field) return null;
  const front = drawerFronts(boards, field).find(
    (b) => b.position.y <= y && b.position.y + b.size.y >= y,
  );
  return front
    ? { field, drawer: front.drawer, bottom: front.position.y, top: front.position.y + front.size.y }
    : { field, bottom: field.bottom.at, top: field.top.at };
}

/** The rectangle round all the slots, in millimetres. */
export const around = (slots: Slot[]) => ({
  left: Math.min(...slots.map((s) => s.field.left.at)),
  right: Math.max(...slots.map((s) => s.field.right.at)),
  bottom: Math.min(...slots.map((s) => s.bottom)),
  top: Math.max(...slots.map((s) => s.top)),
});

/** Boards of drawers that reach into a compartment. */
export const drawersIn = (boards: Board[], field: Compartment) => [
  ...new Set(
    boards
      .filter(
        (b) =>
          b.drawer &&
          Math.min(b.position.x + b.size.x, field.right.at) - Math.max(b.position.x, field.left.at) >
            1 &&
          Math.min(b.position.y + b.size.y, field.top.at) - Math.max(b.position.y, field.bottom.at) >
            1,
      )
      .map((b) => b.drawer!),
  ),
];

/** Plain doors reaching over the rectangle by more than a neighbour's lap. */
export const doorsOver = (boards: Board[], area: ReturnType<typeof around>) =>
  boards.filter(
    (b) =>
      b.role === 'door' &&
      Math.min(b.position.x + b.size.x, area.right) - Math.max(b.position.x, area.left) > 10 &&
      Math.min(b.position.y + b.size.y, area.top) - Math.max(b.position.y, area.bottom) > 10,
  );

/**
 * Doors with an inner drawer behind them. They need hinges with zero protrusion
 * (Blum CLIP top 155°), so that the opened door is out of the drawer's way.
 */
export const doorsOverInner = (boards: Board[]) =>
  boards.filter(
    (door) =>
      door.role === 'door' &&
      boards.some(
        (b) =>
          b.inner &&
          Math.min(b.position.x + b.size.x, door.position.x + door.size.x) >
            Math.max(b.position.x, door.position.x) &&
          Math.min(b.position.y + b.size.y, door.position.y + door.size.y) >
            Math.max(b.position.y, door.position.y),
      ),
  );

/**
 * One or two doors over everything in the slots, in place of any door already
 * there. Drawers behind them lose their fronts and become inner drawers. Returns
 * the boards unchanged when one of those cannot be an inner drawer.
 */
export function addDoorsOver(
  params: CustomParams,
  custom: CustomBoard[],
  slots: Slot[],
  count: 1 | 2,
  newId: () => string,
): CustomBoard[] {
  if (slots.length === 0) return custom;
  const { boards } = buildCustom(params, custom);
  const area = around(slots);

  const hidden = boards.filter((b) => {
    if (b.role !== 'drawerFront') return false;
    const x = b.position.x + b.size.x / 2;
    const y = b.position.y + b.size.y / 2;
    return x > area.left && x < area.right && y > area.bottom && y < area.top;
  });
  const inner = new Set(hidden.map((b) => b.drawer!));
  // MERIVOBOX has no inner drawer of height N.
  if (custom.some((b) => b.drawer && inner.has(b.drawer) && b.name?.includes('MERIVOBOX N')))
    return custom;

  const outermost = (key: 'left' | 'right' | 'bottom' | 'top', value: number) =>
    slots.find((s) =>
      key === 'left' || key === 'right' ? s.field[key].at === value : s[key] === value,
    )!;
  const edge = (key: 'left' | 'right' | 'bottom' | 'top'): Ref => {
    const slot = outermost(key, area[key]);
    // A drawer with others beyond it ends part way up a compartment.
    if ((key === 'bottom' || key === 'top') && slot.drawer) {
      const more = drawerFronts(boards, slot.field).some((b) =>
        key === 'bottom' ? b.position.y < slot.bottom : b.position.y > slot.bottom,
      );
      if (more) return placed(params, 'y', area[key], area[key]);
    }
    // Across the whole width or height, to see whether a board is shared.
    const field: Compartment = {
      ...slot.field,
      ...(key === 'left' || key === 'right'
        ? { bottom: slot.field.bottom, top: slot.field.top }
        : { left: slot.field.left, right: slot.field.right }),
    };
    return doorEdge(boards, field, key);
  };
  const [left, right, bottom, top] = (['left', 'right', 'bottom', 'top'] as const).map(edge) as [
    Ref,
    Ref,
    Ref,
    Ref,
  ];

  const old = new Set(doorsOver(boards, area).map((b) => b.id));
  const gone = new Set(hidden.map((b) => b.id));
  const hiddenAway = [...old]
    .reduce((list, id) => deleteBoard(params, list, id), custom)
    .filter((b) => !gone.has(b.id))
    .map((b) => (b.drawer && inner.has(b.drawer) ? { ...b, inner: true } : b));
  // A metal drawer loses its board front and gets Blum's internal one.
  const kept = [...inner].reduce((list, drawer) => {
    const name = list.find((b) => b.drawer === drawer && b.name)?.name;
    const height = /MERIVOBOX (\w)/.exec(name ?? '')?.[1] as MerivoboxHeight | undefined;
    return height ? withInnerFront(list, drawer, height, 'rail', newId) : list;
  }, hiddenAway);

  const middle = (area.left + area.right) / 2;
  const spans: [End, End, CustomBoard['hinge']][] =
    count === 1
      ? [[left, right, undefined]]
      : [
          [left, placed(params, 'x', middle - GAP / 2, middle), 'left'],
          [placed(params, 'x', middle + GAP / 2, middle), right, 'right'],
        ];
  return [
    ...kept,
    ...spans.map(
      ([from, to, hinge]): CustomBoard => ({
        id: newId(),
        role: 'door',
        material: 'front',
        thicknessAxis: 'z',
        grainAxis: 'y',
        banded: ['-x', '+x', '-y', '+y'],
        ...(hinge && { hinge }),
        axes: {
          x: { from, to },
          y: { from: bottom, to: top },
          z: { at: atBox(1), grow: 'plus' },
        },
      }),
    ),
  ];
}
