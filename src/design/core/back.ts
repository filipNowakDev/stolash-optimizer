// How the back of a custom box is fitted (docs/PRD-designer.md section 8). Pure.
//
// Nothing is stored: the style is read off where the boards are, and choosing
// another one moves them.
import { FACTORY_CABINET, type Axis, type Board } from './cabinet';
import { bodyOf } from './cabinet';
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

export type BackSpec =
  /** Nailed onto the rear edges. */
  | { style: 'overlay'; margin: number }
  /** Let into a rebate milled along the rear edges, flush with them. */
  | { style: 'rebate'; width: number }
  /** In a slot milled some way in from the rear edge. */
  | { style: 'groove'; offset: number; depth: number }
  | { style: 'none' };

export type BackStyle = BackSpec['style'];
export const BACK_STYLES: BackStyle[] = ['overlay', 'rebate', 'groove', 'none'];

const CLEARANCE = FACTORY_CABINET.backClearance;
const round = (value: number) => Math.round(value * 1000) / 1000;

const walls = (boards: Board[], axis: Axis) =>
  boards.filter(
    (b) => b.thicknessAxis === axis && !b.tilt && !b.drawer && !b.removable && !b.hardware,
  );

/** The outermost uprights and flat boards: the ones a back is fitted to. */
function frame(boards: Board[]) {
  const edge = (axis: Axis, high: boolean) => {
    const list = walls(boards, axis);
    const value = (b: Board) => (high ? b.position[axis] + b.size[axis] : b.position[axis]);
    const best = high ? Math.max(...list.map(value)) : Math.min(...list.map(value));
    return list.filter((b) => Math.abs(value(b) - best) < 0.5);
  };
  const [left, right, bottom, top] = [
    edge('x', false),
    edge('x', true),
    edge('y', false),
    edge('y', true),
  ];
  // One upright cannot be both sides.
  return {
    left: left[0],
    right: right[0] === left[0] ? undefined : right[0],
    bottom: bottom[0],
    top: top[0] === bottom[0] ? undefined : top[0],
    all: new Set([...left, ...right, ...bottom, ...top].map((b) => b.id)),
  };
}

/** Whether there is a carcass for a back to be fitted to. */
export function takesBack(params: CustomParams, custom: CustomBoard[]): boolean {
  const { left, right, bottom, top } = frame(buildCustom(params, custom).boards);
  return !!(left && right && bottom && top);
}

export function backOf(params: CustomParams, custom: CustomBoard[]): BackSpec {
  const { boards } = buildCustom(params, custom);
  const back = boards.find((b) => b.role === 'back' && !b.tilt);
  if (!back) return { style: 'none' };
  const { left } = frame(boards);
  const rear = back.position.z;
  if (!left || left.position.z >= rear + back.size.z - 0.5)
    return { style: 'overlay', margin: round(back.position.x) };
  // How far the back reaches into the thickness of the left side.
  const into = round(left.position.x + left.size.x - back.position.x + CLEARANCE / 2);
  return rear < 0.5
    ? { style: 'rebate', width: into }
    : { style: 'groove', offset: round(rear), depth: into };
}

/** Whether the numbers make a back that can be milled and fitted. */
export function validBack(params: CustomParams, spec: BackSpec): boolean {
  if (spec.style === 'overlay') return spec.margin >= 0 && spec.margin < Math.min(params.W, bodyOf(params).H) / 2;
  if (spec.style === 'rebate') return spec.width > 0 && spec.width < params.T;
  if (spec.style === 'groove')
    return (
      spec.depth > 0 &&
      spec.depth < params.T &&
      spec.offset > 0 &&
      spec.offset + params.Tb < params.D
    );
  return true;
}

/** Fits the back another way. Returns the boards unchanged when that cannot be done. */
export function setBack(
  params: CustomParams,
  custom: CustomBoard[],
  spec: BackSpec,
): CustomBoard[] {
  const built = buildCustom(params, custom);
  const { boards } = built;
  const { left, right, bottom, top, all } = frame(boards);
  if (!left || !right || !bottom || !top || !validBack(params, spec)) return custom;
  const old = custom.find((b) => b.role === 'back' && !b.tilt);
  const id = old?.id ?? 'back';
  const rearNow = boards.find((b) => b.id === old?.id);
  const reach = Math.max(params.Tb, rearNow ? rearNow.position.z + rearNow.size.z : 0) + 0.5;

  /** Whether a depth is measured from the rear of the box or from the back. */
  const fromRear = (end: End) =>
    !isLength(end) &&
    (end.to === null ? end.at === 0 && end.offset <= reach : end.to === old?.id);

  const moved = custom
    .filter((b) => b.id !== old?.id)
    .map((board) => {
      const z = board.axes.z;
      if ('at' in z || !fromRear(z.from)) return board;
      // The carcass runs the full depth round a let in back; what is inside stops at it.
      const through =
        spec.style === 'none' || (spec.style !== 'overlay' && all.has(board.id));
      const from: Ref = through ? atBox(0) : atFace(id, 'max');
      return { ...board, axes: { ...board.axes, z: { ...z, from } } };
    });
  if (spec.style === 'none') return moved;

  const inside = (offset: number): [Placing, Placing] => [
    { from: atFace(left.id, 'max', -offset), to: atFace(right.id, 'min', offset) },
    { from: atFace(bottom.id, 'max', -offset), to: atFace(top.id, 'min', offset) },
  ];
  const [x, y] =
    spec.style === 'overlay'
      ? ([0, 1].map(() => ({
          from: atBox(0, spec.margin),
          to: atBox(1, -spec.margin),
        })) as [Placing, Placing])
      : inside((spec.style === 'rebate' ? spec.width : spec.depth) - CLEARANCE / 2);

  const back: CustomBoard = {
    id,
    role: 'back',
    material: 'back',
    thicknessAxis: 'z',
    grainAxis: 'y',
    banded: [],
    ...(old?.name && { name: old.name }),
    axes: {
      x,
      y,
      z: { at: atBox(0, spec.style === 'groove' ? spec.offset : 0), grow: 'plus' },
    },
  };
  const at = old ? custom.indexOf(old) : moved.length;
  const result = [...moved.slice(0, at), back, ...moved.slice(at)];
  return buildCustom(params, result).errors.length > built.errors.length ? custom : result;
}
