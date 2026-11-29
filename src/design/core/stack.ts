// Shelves or drawers one over another in a space (docs/PRD-designer.md section 8).
// Pure.
//
// The heights that were set by hand are kept in millimetres; the others share
// what is left equally. Worked out afresh whenever the space changes.
import type { CustomBoard, CustomParams, Ref } from './custom';

export interface Stack {
  /** The same for everything stacked together. */
  id: string;
  /** Where the lowest space starts and the highest ends. */
  low: Ref;
  high: Ref;
  /** From the bottom up: a height set by hand, or null for an equal share. */
  spaces: (number | null)[];
  /** What lies between two spaces: a shelf, or the gap between drawer fronts. */
  gap: 'T' | 'doorGap';
  /** Which space this place is measured from, and which end of it. */
  index: number;
  edge: 'from' | 'to';
}

/** A place that goes with one end of a space of a stack. */
export const stackRef = (stack: Stack, offset = 0): Ref => ({ to: null, at: 0, offset, stack });

export const stackOf = (ref: Ref): Stack | undefined => (ref.to === null ? ref.stack : undefined);

/** Where every space starts and ends, given where the lowest starts and the highest ends. */
export function spacesBetween(
  { spaces, gap }: Pick<Stack, 'spaces' | 'gap'>,
  low: number,
  high: number,
  params: CustomParams,
): { from: number; to: number }[] {
  const between = params[gap];
  const held = spaces.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  const free = spaces.filter((s) => s === null).length;
  const room = high - low - (spaces.length - 1) * between - held;
  let share = free > 0 ? room / free : 0;
  // Drawer fronts are alike in half millimetres; the rest goes under the lowest.
  if (gap === 'doorGap') share = Math.floor(share * 2 + 1e-6) / 2;
  let from = low + (gap === 'doorGap' ? room - share * free : 0);
  return spaces.map((space) => {
    const to = from + (space ?? share);
    const result = { from, to };
    from = to + between;
    return result;
  });
}

const own = (board: CustomBoard) => {
  const placing = board.axes.y;
  return 'at' in placing ? stackOf(placing.at) : undefined;
};

/** The shelf's place in a stack, when it still has one. */
export const shelfStack = (board: CustomBoard): Stack | undefined =>
  board.role === 'shelf' && !board.drawer && !board.tilt ? own(board) : undefined;

/** Something always has to give: without an equal share, the one named does. */
export function loosened(spaces: (number | null)[], at: number): (number | null)[] {
  return spaces.includes(null) ? spaces : spaces.map((s, i) => (i === at ? null : s));
}

/** Gives every shelf of a stack new spaces, and `index` where each now stands. */
export function restack(
  custom: CustomBoard[],
  id: string,
  spaces: (number | null)[],
  index: (old: number) => number = (old) => old,
): CustomBoard[] {
  return custom.map((board) => {
    const stack = shelfStack(board);
    if (stack?.id !== id) return board;
    const placing = board.axes.y as { at: Ref & { to: null }; grow: 'plus' | 'minus' };
    const next = { ...stack, spaces, index: index(stack.index) };
    return { ...board, axes: { ...board.axes, y: { ...placing, at: { ...placing.at, stack: next } } } };
  });
}

/** Sets one space by hand; its neighbour gives way when nothing else can. */
export function hold(
  custom: CustomBoard[],
  stack: Stack,
  space: number,
  height: number,
): CustomBoard[] {
  const neighbour = space + 1 < stack.spaces.length ? space + 1 : space - 1;
  const spaces = stack.spaces.map((s, i) => (i === space ? Math.round(height * 1000) / 1000 : s));
  return restack(custom, stack.id, loosened(spaces, neighbour));
}

/** The stack without one of its shelves: the spaces either side become one. */
export function unstack(
  params: CustomParams,
  custom: CustomBoard[],
  stack: Stack,
): CustomBoard[] {
  const { index } = stack;
  const [below, above] = [stack.spaces[index]!, stack.spaces[index + 1]!];
  const one = below === null || above === null ? null : below + params.T + above;
  const spaces = [...stack.spaces.slice(0, index), one, ...stack.spaces.slice(index + 2)];
  return restack(custom, stack.id, loosened(spaces, index), (old) => (old > index ? old - 1 : old));
}
