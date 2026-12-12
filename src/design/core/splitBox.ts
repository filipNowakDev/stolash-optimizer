// Making a custom box of two bodies, one on the other: sides and back cut at the joint
// and a double top there. Fronts are left exactly as they are. Works on the boards a
// carcass or a wardrobe is made of, found by their ids (docs/PRD-designer.md section 6). Pure.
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
const CUT = /^(side-left|side-right|divider|back)$/;

/** The id of the upper half: `shelf-1` gives `shelf-upper-1`, `side-left` gives `side-left-upper`. */
export const upperId = (id: string) =>
  /^shelf-\d+$/.test(id) ? id.replace(/-(\d+)$/, '-upper-$1') : `${id}-upper`;

const isRef = (end: End): end is Ref => !('length' in end);
const span = (placing: Placing) => ('from' in placing ? placing : null);

type FaceRef = Extract<Ref, { to: string }>;
const isFace = (v: unknown): v is FaceRef =>
  !!v && typeof v === 'object' && typeof (v as FaceRef).to === 'string' && 'side' in v;

/** Replaces every reference to a board's face by what `change` makes of it. */
function reanchor<V>(value: V, change: (ref: FaceRef) => FaceRef | null): V {
  if (Array.isArray(value)) return value.map((v) => reanchor(v, change)) as V;
  if (isFace(value)) return (change(value) ?? value) as V;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, reanchor(v, change)])) as V;
  }
  return value;
}

/** Whether the box has what a joint is made of. */
export const canSplit = (boards: CustomBoard[]) =>
  ['side-left', 'side-right', 'bottom', 'top'].every((id) => boards.some((b) => b.id === id));

/** Whether the box is made of two bodies now. */
export const isSplit = (boards: CustomBoard[]) => boards.some((b) => b.id === 'top-lower');

/** Puts the two bodies back into one. `pair` is the one board of the double top to take out. */
function join(params: CustomParams, boards: CustomBoard[], pair?: string): CustomBoard[] {
  const uppers = boards.filter((b) => boards.some((l) => upperId(l.id) === b.id && l.id !== b.id));
  const joined = boards.map((board) => {
    const upper = uppers.find((u) => u.id === upperId(board.id));
    const lower = span(board.axes.y);
    const top = upper && span(upper.axes.y);
    return upper && lower && top ? { ...board, axes: { ...board.axes, y: { ...lower, to: top.to } } } : board;
  });
  const gone = [...(pair ? [pair] : ['bottom-upper', 'top-lower']), ...uppers.filter((u) => u.id !== 'bottom-upper').map((u) => u.id)];
  return gone.reduce((rest, id) => (rest.some((b) => b.id === id) ? removeBoard(params, rest, id) : rest), joined);
}

/** Fronts of compartments, measured from the boards between them. */
const compartmentFront = (b: CustomBoard) => ['door', 'blind'].includes(b.role) || !!b.drawer;

const holds = (b: CustomBoard, id: string) => {
  let held = false;
  reanchor(b.axes, (ref) => {
    if (ref.to === id) held = true;
    return null;
  });
  return held;
};

/**
 * Takes the split out. Where fronts are measured from the double top, one board stays
 * there as a fixed shelf, in the middle of the joint, where they ended before it was one;
 * otherwise the box is as it was without the joint.
 */
function unsplit(params: CustomParams, boards: CustomBoard[]): CustomBoard[] {
  const held = boards.some((b) => compartmentFront(b) && (holds(b, 'top-lower') || holds(b, 'bottom-upper')));
  if (!held) return join(params, boards);
  const upper = boards.find((b) => b.id === 'bottom-upper')!;
  const at = 'at' in upper.axes.y && upper.axes.y.at;
  if (!at || at.to !== null) return join(params, boards);
  const joint = at.offset;
  const T = params.T;
  // Where each face of the pair stands from the joint, and from the underside of the shelf.
  const rel = { 'bottom-upper': { min: 0, max: T }, 'top-lower': { min: -T, max: 0 } } as const;
  const moved = boards.map((b) =>
    reanchor(b, (ref) => {
      const faces = rel[ref.to as keyof typeof rel];
      return faces ? { ...ref, to: 'shelf-joint', side: 'min', offset: ref.offset + faces[ref.side] + T / 2 } : null;
    }),
  );
  const shelf = moved.map((b) =>
    b.id === 'bottom-upper'
      ? { ...b, id: 'shelf-joint', role: 'shelf' as const, axes: { ...b.axes, y: { at: atBox(0, joint - T / 2), grow: 'plus' as const } } }
      : b,
  );
  return join(params, shelf, 'top-lower');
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
  if (!(split > 0)) return { params: { ...params, split: 0 }, boards: isSplit(boards) ? unsplit(params, boards) : boards };
  const whole = isSplit(boards) ? join(params, boards) : boards;
  const joint = splitAt({ split, legs: params.legs })!;
  if (!canSplit(whole)) return null;

  const cut = (board: CustomBoard): CustomBoard[] => {
    const y = span(board.axes.y);
    if (!CUT.test(board.id) || !y || !isRef(y.from) || !isRef(y.to)) return [board];
    const offset = (ref: Ref) => ('offset' in ref ? ref.offset : 0);
    const lowerTo = y.to.to === null ? atBox(0, joint) : atFace('top-lower', 'min', offset(y.to));
    const upperFrom = y.from.to === null ? atBox(0, joint) : atFace('bottom-upper', 'max', offset(y.from));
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

/**
 * Turns a fixed board across the whole box into the joint of two bodies. The double top
 * is centred on it, so the joint is where the fronts of the compartments on both sides part,
 * and no front moves or changes size. Null where the board is not one that can be, the box
 * is split already, or the result does not fit.
 */
export function splitAtBoard(
  params: CustomParams,
  boards: CustomBoard[],
  boardId: string,
): { params: CustomParams; boards: CustomBoard[] } | null {
  if (isSplit(boards) || !canSplit(boards) || boardId === 'bottom' || boardId === 'top') return null;
  const board = buildCustom(params, boards).boards.find((b) => b.id === boardId);
  const across = board && board.thicknessAxis === 'y' && !board.tilt && !board.points && !board.removable;
  if (!across || Math.abs(board.size.y - params.T) > 0.5) return null;
  // It must reach from side to side, as a top and a bottom do.
  if (board.position.x > params.T + 0.5 || board.position.x + board.size.x < params.W - params.T - 0.5) return null;

  const joint = board.position.y + board.size.y / 2;
  const made = setSplit(params, boards, joint + params.legs);
  if (!made) return null;
  // What was measured from the board is measured from the joint instead, to the same place.
  const T = params.T;
  const rest = made.boards
    .filter((b) => b.id !== boardId)
    .map((b) =>
      reanchor(b, (ref) =>
        ref.to === boardId ? { ...ref, to: 'bottom-upper', side: 'min', offset: ref.offset + (ref.side === 'max' ? T / 2 : -T / 2) } : null,
      ),
    );
  return buildCustom(made.params, rest).errors.length > 0 ? null : { params: made.params, boards: rest };
}
