// The gaps of a custom box: round the fronts, between them, and round removable
// shelves (docs/PRD-designer.md section 8). Pure.
//
// Boards hold their places as offsets, so changing a gap moves the offsets of
// those already there by the difference.
import type { CustomBoard, CustomParams, End, Ref } from './custom';
import { buildCustom, isLength } from './custom';

export const GAP_FIELDS = ['reveal', 'doorGap', 'shelfClearance', 'shelfSetback'] as const;
export type GapField = (typeof GAP_FIELDS)[number];

const round = (value: number) => Math.round(value * 1000) / 1000;
const FRONTS = ['door', 'drawerFront', 'blind'];
/** The double top of two bodies: fronts part at the joint between them, a gap across it. */
const JOINT = new Set(['top-lower', 'bottom-upper', 'shelf-joint']);

/**
 * Whether a front's edge is at the outside of the box (a reveal) or next to
 * another front (a gap, of which each side takes half).
 */
function kind(
  ref: Ref,
  high: boolean,
  blind: Set<string>,
  /** With no reveal at present, a nought says nothing about intent. */
  flushMeant: boolean,
): 'reveal' | 'half' | 'whole' | null {
  if (ref.to === null) {
    if (ref.at === (high ? 1 : 0)) return 'reveal';
    return 'half';
  }
  if (JOINT.has(ref.to)) return 'half';
  // Measured from a blind front: the whole gap lies between them, unless the
  // door closes over its edge.
  if (blind.has(ref.to)) return (high ? ref.offset < 0 : ref.offset > 0) ? 'whole' : 'reveal';
  // Flush on purpose, as a wardrobe door starting under its bottom board.
  if (flushMeant && Math.abs(ref.offset) < 1e-9) return null;
  // The outer face of the board, or its inner face for a door set inside it.
  if (ref.side === (high ? 'max' : 'min')) return 'reveal';
  return (high ? ref.offset < 0 : ref.offset > 0) ? 'reveal' : 'half';
}

export function setGaps(
  params: CustomParams,
  custom: CustomBoard[],
  field: GapField,
  value: number,
): { params: CustomParams; boards: CustomBoard[] } {
  const unchanged = { params, boards: custom };
  const by = value - params[field];
  if (!(value >= 0 && value <= 50) || by === 0) return unchanged;
  const next = { ...params, [field]: value };
  const blind = new Set(custom.filter((b) => b.role === 'blind').map((b) => b.id));

  const shift = (end: End, amount: number): End =>
    isLength(end) ? end : { ...end, offset: round(end.offset + amount) };

  const boards = custom.map((board) => {
    const { x, y, z } = board.axes;

    if (field === 'reveal' || field === 'doorGap') {
      if (!FRONTS.includes(board.role) || board.thicknessAxis !== 'z') return board;
      const move = (end: End, high: boolean): End => {
        if (isLength(end)) return end;
        // Stacked places follow the gap by themselves; the space they are in may not.
        if (end.to === null && end.stack) {
          const { low, high: top } = end.stack;
          const stack = { ...end.stack, low: move(low, false) as Ref, high: move(top, true) as Ref };
          return { ...end, stack };
        }
        let which = kind(end, high, blind, params.reveal > 0);
        // The free edge of a blind front stands where it was put.
        if (board.role === 'blind' && which === 'half') which = null;
        // Into the front: up from a low edge, down from a high one.
        const inward = high ? -1 : 1;
        if (field === 'reveal') return which === 'reveal' ? shift(end, inward * by) : end;
        if (which === 'half') return shift(end, (inward * by) / 2);
        return which === 'whole' ? shift(end, inward * by) : end;
      };
      const axes = { ...board.axes };
      if (!('at' in x)) axes.x = { from: move(x.from, false), to: move(x.to, true) };
      if (!('at' in y)) axes.y = { from: move(y.from, false), to: move(y.to, true) };
      return { ...board, axes };
    }

    if (board.role !== 'shelf' || board.thicknessAxis !== 'y' || board.drawer) return board;
    if (field === 'shelfClearance') {
      if (!board.removable || 'at' in x) return board;
      return { ...board, axes: { ...board.axes, x: { from: shift(x.from, by), to: shift(x.to, -by) } } };
    }
    // The setback: removable shelves ending that far behind the front of the box.
    if (!board.removable || 'at' in z || isLength(z.to) || z.to.to !== null || z.to.at !== 1) return board;
    if (Math.abs(z.to.offset + params.shelfSetback) > 1e-6) return board;
    return { ...board, axes: { ...board.axes, z: { ...z, to: shift(z.to, -by) } } };
  });

  const errors = (p: CustomParams, list: CustomBoard[]) => buildCustom(p, list).errors.length;
  return errors(next, boards) > errors(params, custom) ? unchanged : { params: next, boards };
}
