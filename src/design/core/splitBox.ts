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
function join(params: CustomParams, boards: CustomBoard[]): CustomBoard[] {
  const uppers = boards.filter((b) => boards.some((l) => upperId(l.id) === b.id && l.id !== b.id));
  const joined = boards.map((board) => {
    const upper = uppers.find((u) => u.id === upperId(board.id));
    const lower = span(board.axes.y);
    const top = upper && span(upper.axes.y);
    return upper && lower && top ? { ...board, axes: { ...board.axes, y: { ...lower, to: top.to } } } : board;
  });
  return ['bottom-upper', 'top-lower', ...uppers.map((u) => u.id)].reduce(
    (rest, id) => (rest.some((b) => b.id === id) ? removeBoard(params, rest, id) : rest),
    joined,
  );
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
  if (!(split > 0)) return { params: { ...params, split: 0 }, boards: whole };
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
