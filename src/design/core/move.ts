// Dragging a board (docs/PRD-designer.md section 8, drag editing). Pure.
import type { Axis } from './cabinet';
import { bodyOf } from './cabinet';
import { hold, shelfStack, spacesBetween } from './stack';
import {
  atBox,
  atFace,
  buildCustom,
  isLength,
  type CustomBoard,
  type CustomParams,
  type End,
  type Placing,
  type Ref,
} from './custom';

const SIZE_OF = { x: 'W', y: 'H', z: 'D' } as const;

interface Target {
  position: number;
  ref: Ref;
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * Moves a board along one axis by `delta` mm. A face that ends up within `snap`
 * of the box outline or of another board is measured from there from now on.
 */
export function moveBoard(
  params: CustomParams,
  boards: CustomBoard[],
  id: string,
  axis: Axis,
  delta: number,
  snap: number,
): CustomBoard[] {
  const built = buildCustom(params, boards);
  const rect = built.rects.get(id);
  const board = boards.find((b) => b.id === id);
  const step = Math.round(delta);
  if (!rect || !board || step === 0) return boards;
  const [lo, hi] = rect[axis];

  const size = bodyOf(params)[SIZE_OF[axis]];
  const targets: Target[] = [0, 0.5, 1].map((at) => ({ position: at * size, ref: atBox(at) }));
  for (const [other, extents] of built.rects) {
    // The faces of a tilted board are not where its rectangle says.
    if (other === id || boards.find((b) => b.id === other)?.tilt) continue;
    targets.push({ position: extents[axis][0], ref: atFace(other, 'min') });
    targets.push({ position: extents[axis][1], ref: atFace(other, 'max') });
  }

  // The nearest target to either face decides how far the board really goes.
  let move = step;
  let best = board.tilt ? -1 : snap;
  for (const face of [lo, hi]) {
    for (const target of targets) {
      const distance = Math.abs(face + step - target.position);
      if (distance <= best) {
        best = distance;
        move = target.position - face;
      }
    }
  }
  if (same(move, 0)) return boards;

  // A stacked shelf dragged up or down: the space under it is now set by hand.
  const stack = shelfStack(board);
  if (axis === 'y' && stack) {
    const value = (ref: Ref) =>
      ref.to === null
        ? ref.at * size + ref.offset
        : built.rects.get(ref.to)!.y[ref.side === 'min' ? 0 : 1] + ref.offset;
    const under = spacesBetween(stack, value(stack.low), value(stack.high), params)[stack.index]!;
    const held = hold(boards, stack, stack.index, under.to - under.from + move);
    return buildCustom(params, held).errors.length > built.errors.length ? boards : held;
  }

  const moved = (rebind: boolean): CustomBoard[] => {
    /** A reference to the same face as before, or to one the face has landed on. */
    const shift = (ref: Ref, face: number): Ref => {
      const landed = rebind && targets.find((target) => same(target.position, face + move));
      return landed ? { ...landed.ref, offset: 0 } : { ...ref, offset: ref.offset + move };
    };
    const end = (e: End, face: number): End => (isLength(e) ? e : shift(e, face));
    const placing = board.axes[axis];
    let next: Placing;
    if ('at' in placing) {
      const own = placing.grow === 'plus' ? lo : hi;
      const far = placing.grow === 'plus' ? hi : lo;
      const lands = (face: number) => targets.some((target) => same(target.position, face + move));
      // When only the far face lands on something, the board is measured by that face.
      next =
        rebind && !lands(own) && lands(far)
          ? { at: shift(placing.at, far), grow: placing.grow === 'plus' ? 'minus' : 'plus' }
          : { ...placing, at: shift(placing.at, own) };
    } else next = { from: end(placing.from, lo), to: end(placing.to, hi) };
    return boards.map((b) => (b.id === id ? { ...b, axes: { ...b.axes, [axis]: next } } : b));
  };

  // Snapping to a board that is itself measured from this one would go in a circle.
  const snapped = moved(!board.tilt);
  return buildCustom(params, snapped).errors.length > built.errors.length ? moved(false) : snapped;
}
