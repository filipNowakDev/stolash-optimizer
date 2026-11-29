// Deleting a whole compartment (docs/PRD-designer.md section 8). Pure.
//
// Either a neighbour takes its space, or the box gets narrower or lower by it.
import { deleteBoard, isShared, shelvesIn, type Compartment } from './compartments';
import { bodyOf } from './cabinet';
import { buildCustom, type CustomBoard, type CustomParams, type End, type Ref } from './custom';
import { blindsOver } from './fixedFront';
import { doorsOver, drawersIn } from './openings';

export type Side = keyof Compartment;
type Along = 'x' | 'y';

const SIZE_OF = { x: 'W', y: 'H' } as const;

const axisOf = (side: Side): Along => (side === 'left' || side === 'right' ? 'x' : 'y');

/** Takes out what is in a compartment: drawers, removable shelves and its own doors. */
export function emptied(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
): CustomBoard[] {
  const { boards } = buildCustom(params, custom);
  const drawers = new Set(drawersIn(boards, field));
  const area = {
    left: field.left.at,
    right: field.right.at,
    bottom: field.bottom.at,
    top: field.top.at,
  };
  // A door reaching well beyond this compartment belongs to others too.
  const lap = 2 * params.T;
  const doors = [...doorsOver(boards, area), ...blindsOver(boards, area)].filter(
    (d) =>
      d.position.x >= area.left - lap &&
      d.position.x + d.size.x <= area.right + lap &&
      d.position.y >= area.bottom - lap &&
      d.position.y + d.size.y <= area.top + lap,
  );
  const gone = new Set([...shelvesIn(boards, field), ...doors.map((d) => d.id)]);
  return custom.filter((b) => !gone.has(b.id) && !(b.drawer && drawers.has(b.drawer)));
}

/**
 * The sides on which this compartment can be joined with its neighbour: a board
 * is there to remove, and it does not also run past other compartments' edges.
 */
export function joinable(params: CustomParams, custom: CustomBoard[], field: Compartment): Side[] {
  const { boards } = buildCustom(params, custom);
  return (['left', 'right', 'bottom', 'top'] as const).filter((side) => {
    if (!isShared(boards, field, side)) return false;
    const cross = axisOf(side) === 'x' ? 'y' : 'x';
    const [low, high] = cross === 'x' ? [field.left, field.right] : [field.bottom, field.top];
    const board = field[side].board!;
    return (
      board.position[cross] >= low.at - 0.5 &&
      board.position[cross] + board.size[cross] <= high.at + 0.5
    );
  });
}

/** Empties the compartment and removes the board between it and that neighbour. */
export function join(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  side: Side,
): CustomBoard[] {
  return deleteBoard(params, emptied(params, custom, field), field[side].board!.id);
}

/**
 * Takes a column (`x`) or row (`y`) out of the box, which gets that much smaller.
 * Only for a compartment running the whole way across the other direction.
 * Returns null where it is not one, or the rest cannot be kept.
 */
export function cutOut(
  params: CustomParams,
  custom: CustomBoard[],
  field: Compartment,
  axis: Along,
): { params: CustomParams; boards: CustomBoard[] } | null {
  const { boards, errors } = buildCustom(params, custom);
  const across: Side[] = axis === 'x' ? ['bottom', 'top'] : ['left', 'right'];
  if (across.some((side) => isShared(boards, field, side))) return null;
  const sides: Side[] = axis === 'x' ? ['right', 'left'] : ['top', 'bottom'];
  const side = sides.find((s) => isShared(boards, field, s));
  if (!side) return null;

  // The compartment and the board that goes with it.
  const board = field[side].board!;
  const forward = side === 'right' || side === 'top';
  const [low, high] = axis === 'x' ? [field.left, field.right] : [field.bottom, field.top];
  const from = forward ? low.at : board.position[axis];
  const to = forward ? board.position[axis] + board.size[axis] : high.at;
  const by = to - from;

  const key = SIZE_OF[axis];
  const size = bodyOf(params)[key];
  // The box as typed gets smaller; places are worked out without its legs.
  const next = { ...params, [key]: Math.round((params[key] - by) * 1000) / 1000 };
  const room = bodyOf(next)[key];
  const joined = join(params, custom, field, side);

  /** Places measured from the box move up with what is beyond the cut. */
  const moved = (ref: Ref): Ref => {
    // The far edge follows the box by itself.
    if (ref.to === null && ref.stack) {
      const { low, high } = ref.stack;
      const stack =
        axis === 'y' ? { ...ref.stack, low: moved(low), high: moved(high) } : ref.stack;
      return { ...ref, stack };
    }
    if (ref.to !== null || ref.at === 1) return ref;
    const value = ref.at * size + ref.offset;
    const at = value >= to - 0.5 ? value - by : Math.min(value, from);
    if (ref.at === 0) return { ...ref, offset: at };
    const share = Math.round((at / room) * 1000) / 1000;
    return { to: null, at: share, offset: Math.round((at - share * room) * 1000) / 1000 };
  };
  const end = (value: End): End => ('length' in value ? value : moved(value));
  const result = joined.map((b) => {
    const placing = b.axes[axis];
    return {
      ...b,
      axes: {
        ...b.axes,
        [axis]:
          'at' in placing
            ? { ...placing, at: moved(placing.at) }
            : { from: end(placing.from), to: end(placing.to) },
      },
    };
  });
  return buildCustom(next, result).errors.length > errors.length
    ? null
    : { params: next, boards: result };
}
