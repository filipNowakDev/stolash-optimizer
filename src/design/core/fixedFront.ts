// A door beside a fixed front, as in a corner cupboard: part of the opening is
// closed for good, the rest opens, and nothing stands behind the joint. Pure.
import type { Board } from './cabinet';
import { atFace, buildCustom, type CustomBoard, type CustomParams, type End } from './custom';
import { addDoorsOver, around, drawersIn, type Slot } from './openings';

/** The narrowest door and fixed front worth making. */
const MIN_DOOR = 100;
const MIN_FIXED = 50;

export interface FixedFront {
  /** Which side of the opening is closed. */
  side: 'left' | 'right';
  /** The width of the fixed front itself, mm. */
  width: number;
  /**
   * Where the door hangs: on the fixed front, with blind corner hinges, or on
   * the other side of the cabinet with ordinary ones.
   */
  hungOn: 'fixed' | 'side';
}

/** Fixed fronts reaching into an area. */
export const blindsOver = (boards: Board[], area: ReturnType<typeof around>) =>
  boards.filter(
    (b) =>
      b.role === 'blind' &&
      Math.min(b.position.x + b.size.x, area.right) - Math.max(b.position.x, area.left) > 10 &&
      Math.min(b.position.y + b.size.y, area.top) - Math.max(b.position.y, area.bottom) > 10,
  );

/**
 * Puts a fixed front and a door over the slots, in place of any fronts there.
 * Returns the boards unchanged when they do not fit, or drawers are in the way:
 * a drawer cannot pull out past a front that stays shut.
 */
export function addDoorBesideFixed(
  params: CustomParams,
  custom: CustomBoard[],
  slots: Slot[],
  { side, width, hungOn }: FixedFront,
  newId: () => string,
): CustomBoard[] {
  if (slots.length === 0 || !(width >= MIN_FIXED)) return custom;
  const { boards } = buildCustom(params, custom);
  if (slots.some((slot) => drawersIn(boards, slot.field).length > 0)) return custom;
  const old = new Set(blindsOver(boards, around(slots)).map((b) => b.id));
  const bare = custom.filter((b) => !old.has(b.id));

  // The door a whole opening would get, then shared between the two.
  const withDoor = addDoorsOver(params, bare, slots, 1, newId);
  const door = withDoor.at(-1);
  if (withDoor === bare || door?.role !== 'door') return custom;
  const { from, to } = door.axes.x as { from: End; to: End };
  const id = newId();
  const right = side === 'right';
  const fixed: CustomBoard = {
    ...door,
    id,
    role: 'blind',
    axes: {
      ...door.axes,
      x: right ? { from: { length: width }, to } : { from, to: { length: width } },
    },
  };
  const opening: CustomBoard = {
    ...door,
    hinge: hungOn === 'fixed' ? side : right ? 'left' : 'right',
    ...(hungOn === 'fixed' && { onFixed: true }),
    axes: {
      ...door.axes,
      // Measured from the fixed front, so the two keep their gap.
      x: right
        ? { from, to: atFace(id, 'min', -params.doorGap) }
        : { from: atFace(id, 'max', params.doorGap), to },
    },
  };
  const result = [...withDoor.slice(0, -1), fixed, opening];
  const built = buildCustom(params, result);
  const made = built.boards.find((b) => b.id === door.id);
  return built.errors.length > buildCustom(params, custom).errors.length ||
    !made ||
    made.size.x < MIN_DOOR
    ? custom
    : result;
}
