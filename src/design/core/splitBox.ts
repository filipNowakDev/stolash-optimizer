// Making a custom box of two bodies, one on the other: sides, back and doors cut at the
// joint, and a double top there. Works on the boards a carcass or a wardrobe is made of,
// found by their ids (docs/PRD-designer.md section 6). Pure.
import { splitAt } from './cabinet';
import {
  atBox,
  atFace,
  buildCustom,
  removeBoard,
  type CustomBoard,
  type CustomParams,
  type End,
  type Placing,
  type Ref,
} from './custom';

/** What is cut at the joint. */
const CUT = /^(side-left|side-right|divider|back|door-\d+)$/;

/** The id of the upper half: `door-1` gives `door-upper-1`, `side-left` gives `side-left-upper`. */
export const upperId = (id: string) =>
  /^(door|shelf)-\d+$/.test(id) ? id.replace(/-(\d+)$/, '-upper-$1') : `${id}-upper`;

const isRef = (end: End): end is Ref => !('length' in end);
const span = (placing: Placing) => ('from' in placing ? placing : null);

/** Whether the box has what a joint is made of. */
export const canSplit = (boards: CustomBoard[]) =>
  ['side-left', 'side-right', 'bottom', 'top'].every((id) => boards.some((b) => b.id === id));

/** Whether the box is made of two bodies now. */
export const isSplit = (boards: CustomBoard[]) => boards.some((b) => b.id === 'top-lower');

/** Puts the two bodies back into one. */
function join(params: CustomParams, boards: CustomBoard[], pair?: string): CustomBoard[] {
  const uppers = boards.filter((b) => boards.some((l) => upperId(l.id) === b.id && l.id !== b.id));
  const joined = boards.map((board) => {
    const upper = uppers.find((u) => u.id === upperId(board.id));
    const lower = span(board.axes.y);
    const top = upper && span(upper.axes.y);
    return upper && lower && top ? { ...board, axes: { ...board.axes, y: { ...lower, to: top.to } } } : board;
  });
  return [...(pair ? [pair] : ['bottom-upper', 'top-lower']), ...uppers.filter((u) => u.id !== 'bottom-upper').map((u) => u.id)].reduce(
    (rest, id) => (rest.some((b) => b.id === id) ? removeBoard(params, rest, id) : rest),
    joined,
  );
}

const FRONTS = ['door', 'blind'];
/** The doors that were cut in two, which part at the joint of themselves. */
const CUT_DOOR = /^door-(upper-)?\d+$/;
const compartmentFront = (b: CustomBoard) => FRONTS.includes(b.role) && !CUT_DOOR.test(b.id);

/**
 * Takes the split out. Where fronts of compartments meet at the joint, one board stays
 * there as a fixed shelf, with the fronts ending in the middle of it as they did before
 * it was a joint; otherwise the box is as it was without the joint.
 */
function unsplit(params: CustomParams, boards: CustomBoard[]): CustomBoard[] {
  const meets = (id: string) =>
    boards.some((b) => {
      const y = compartmentFront(b) ? span(b.axes.y) : null;
      return !!y && [y.from, y.to].some((end) => isRef(end) && end.to === id);
    });
  const keep = meets('top-lower') ? 'top-lower' : meets('bottom-upper') ? 'bottom-upper' : null;
  if (!keep) return join(params, boards);

  // Half a board further in, where the fronts ended before.
  const half = (keep === 'bottom-upper' ? 1 : -1) * (params.T / 2);
  const moved = boards.map((b) => {
    const y = compartmentFront(b) ? span(b.axes.y) : null;
    const shift = (end: End): End =>
      isRef(end) && end.to === keep && 'side' in end ? { ...end, offset: end.offset + half } : end;
    return y ? { ...b, axes: { ...b.axes, y: { from: shift(y.from), to: shift(y.to) } } } : b;
  });
  const other = keep === 'top-lower' ? 'bottom-upper' : 'top-lower';
  // The other half of the pair goes; what held on to the kept board keeps holding on.
  const rest = join(params, moved.map((b) => (b.id === keep ? { ...b, id: 'shelf-joint' } : repoint(b, keep, 'shelf-joint'))), other);
  return rest.map((b) => (b.id === 'shelf-joint' ? { ...b, role: 'shelf' as const } : b));
}

/**
 * Cuts the box at `split` mm from the floor, or makes it one body again for 0. Null
 * when it does not fit, or the box lacks the boards to cut.
 */
export function setSplit(
  params: CustomParams,
  boards: CustomBoard[],
  split: number,
): { params: CustomParams; boards: CustomBoard[] } | null {
  const whole = isSplit(boards) ? join(params, boards) : boards;
  if (!(split > 0)) return { params: { ...params, split: 0 }, boards: isSplit(boards) ? unsplit(params, boards) : boards };
  const joint = splitAt({ split, legs: params.legs })!;
  if (!canSplit(whole)) return null;

  const cut = (board: CustomBoard): CustomBoard[] => {
    const y = span(board.axes.y);
    if (!CUT.test(board.id) || !y || !isRef(y.from) || !isRef(y.to)) return [board];
    const door = board.role === 'door';
    const inset = door && 'at' in board.axes.z && board.axes.z.grow === 'minus';
    const offset = (ref: Ref) => ('offset' in ref ? ref.offset : 0);
    const lowerTo = door
      ? inset
        ? atFace('top-lower', 'min', offset(y.to))
        : atFace('top-lower', 'max', -params.doorGap / 2)
      : y.to.to === null
        ? atBox(0, joint)
        : atFace('top-lower', 'min', offset(y.to));
    const upperFrom = door
      ? inset
        ? atFace('bottom-upper', 'max', offset(y.from))
        : atFace('bottom-upper', 'min', params.doorGap / 2)
      : y.from.to === null
        ? atBox(0, joint)
        : atFace('bottom-upper', 'max', offset(y.from));
    return [
      { ...board, axes: { ...board.axes, y: { from: y.from, to: lowerTo } } },
      { ...structuredClone(board), id: upperId(board.id), axes: { ...board.axes, y: { from: upperFrom, to: y.to } } },
    ];
  };

  const double = (from: string, id: string, role: 'top' | 'bottom', y: Placing): CustomBoard => {
    const source = whole.find((b) => b.id === from)!;
    return { ...structuredClone(source), id, role, axes: { ...source.axes, y } };
  };
  const result = [
    ...whole.flatMap(cut),
    double('top', 'top-lower', 'top', { at: atBox(0, joint), grow: 'minus' }),
    double('bottom', 'bottom-upper', 'bottom', { at: atBox(0, joint), grow: 'plus' }),
  ];
  const next = { ...params, split };
  return buildCustom(next, result).errors.length > 0 ? null : { params: next, boards: result };
}

/** Points everything that referred to `from` at `to`. */
function repoint<V>(value: V, from: string, to: string): V {
  if (Array.isArray(value)) return value.map((v) => repoint(v, from, to)) as V;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [key, key === 'to' && v === from ? to : repoint(v, from, to)]),
    ) as V;
  }
  return value;
}

/**
 * Turns a fixed board across the whole box into the joint of two bodies: as the floor
 * of the compartment over it (`bottom`, the board becomes the bottom of the upper body
 * and a top is added under it) or as the ceiling of the compartment under it (`top`,
 * it becomes the top of the lower body and a bottom is added over it). Null where the
 * board is not one that can be, the box is split already, or the result does not fit.
 */
export function splitAtBoard(
  params: CustomParams,
  boards: CustomBoard[],
  boardId: string,
  side: 'bottom' | 'top',
): { params: CustomParams; boards: CustomBoard[] } | null {
  if (isSplit(boards) || !canSplit(boards) || boardId === 'bottom' || boardId === 'top') return null;
  const board = buildCustom(params, boards).boards.find((b) => b.id === boardId);
  const across = board && board.thicknessAxis === 'y' && !board.tilt && !board.points && !board.removable;
  if (!across || Math.abs(board.size.y - params.T) > 0.5) return null;
  // It must reach from side to side, as a top and a bottom do.
  if (board.position.x > params.T + 0.5 || board.position.x + board.size.x < params.W - params.T - 0.5) return null;

  const joint = side === 'bottom' ? board.position.y : board.position.y + board.size.y;
  const made = setSplit(params, boards, joint + params.legs);
  if (!made) return null;
  const target = side === 'bottom' ? 'bottom-upper' : 'top-lower';
  // Fronts of the compartments ended in the middle of the board, a gap apart. They now
  // meet at the joint instead, where the two bodies part.
  const seam = side === 'bottom' ? { to: 'bottom-upper', side: 'min' as const } : { to: 'top-lower', side: 'max' as const };
  const gap = params.doorGap / 2;
  const meet = (end: End, offset: number): End =>
    isRef(end) && end.to === boardId ? atFace(seam.to, seam.side, offset) : end;
  const joined = (b: CustomBoard): CustomBoard => {
    const y = span(b.axes.y);
    return y && ['door', 'blind'].includes(b.role)
      ? { ...b, axes: { ...b.axes, y: { from: meet(y.from, gap), to: meet(y.to, -gap) } } }
      : b;
  };
  // The new pair takes its place, so the board itself goes and what it held follows.
  const rest = made.boards
    .filter((b) => b.id !== boardId)
    .map(joined)
    .map((b) => repoint(b, boardId, target));
  return buildCustom(made.params, rest).errors.length > 0 ? null : { params: made.params, boards: rest };
}
