// The carcass template (docs/PRD-designer.md sections 4-6). Pure: no DOM, no 3D library.

export type Axis = 'x' | 'y' | 'z';
export type Face = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';
export type Vector = Record<Axis, number>;

export type BoardRole = 'side' | 'top' | 'bottom' | 'rail' | 'shelf' | 'back' | 'door' | 'panel' | 'blind'
  | 'drawerFront' | 'drawerSide' | 'drawerEnd' | 'drawerBottom' | 'drawerBack' | 'leg' | 'plinth' | 'handle' | 'endPanel';
export type MaterialSlot = 'carcass' | 'front' | 'back';

import type { Milling, Surface } from './finish';
import type { Handle } from './fronts';
import type { Frame } from './frame';
import type { Tilt } from './rotate';
import type { Point } from './shape';

export interface Board {
  /** Stable across regeneration, e.g. "side-left", "shelf-2". */
  id: string;
  role: BoardRole;
  /** The user's name for it; the role names it when absent. */
  name?: string;
  material: MaterialSlot;
  /** Minimum corner. */
  position: Vector;
  size: Vector;
  thicknessAxis: Axis;
  grainAxis: Axis;
  /** To draw it with; absent, its material slot says. */
  colour?: string;
  /** Milled into its face, as it is to be drawn. */
  milled?: Milling;
  /** A front's own milling, in place of the box's. */
  milling?: Milling;
  /** A front's own material, in place of the box's. */
  surface?: Surface;
  /** What board it is, where chosen: its weight goes by it. */
  boardKind?: Surface['kind'];
  handle?: Handle;
  /** For a handle: the front it opens with. */
  leaf?: Board;
  /** Narrow faces only. */
  banded: Face[];
  /** Set when the board is not a rectangle: its points, in box coordinates. */
  points?: Point[];
  /** Turned off the square, about the middle of `position` and `size`. */
  tilt?: Tilt;
  /** In a composition, a turned box's boards stay in its own coordinates. */
  frame?: Frame;
  /** Shared by the boards of one drawer. */
  drawer?: string;
  /** Bought, not cut: drawn, but not a part. */
  hardware?: boolean;
  /** Which side a door hangs on. Absent, it hangs on the side of the box it is nearer. */
  hinge?: 'left' | 'right';
  /** Part of a drawer that sits behind a door. */
  inner?: boolean;
  /** A shelf resting on pins: it is inside a compartment and divides nothing. */
  removable?: boolean;
  /** A door hung on a fixed front rather than on the cabinet: blind corner hinges. */
  onFixed?: boolean;
  /** The id of the drawer type that made it. */
  drawerType?: string;
  /** Which bought piece this is, when it is cut to length: see innerFront.ts. */
  item?: 'frontPiece' | 'frontPieceGroove' | 'gallery' | 'glass' | 'boxcap' | 'ubFront' | 'ubRail';
}

export const CHOICES = {
  joint: ['sidesThrough', 'topBottomThrough'],
  topStyle: ['panel', 'rails'],
  back: ['overlay', 'rebate', 'groove', 'none'],
  shelfType: ['adjustable', 'fixed'],
  doorMount: ['overlay', 'inset'],
  blind: ['none', 'left', 'right'],
  blindMount: ['flush', 'behind'],
} as const;

type Choice<K extends keyof typeof CHOICES> = (typeof CHOICES)[K][number];

export interface CarcassParams {
  W: number;
  H: number;
  D: number;
  /** Material thicknesses T, Tf and Tb. */
  T: number;
  Tf: number;
  Tb: number;
  joint: Choice<'joint'>;
  topStyle: Choice<'topStyle'>;
  railDepth: number;
  back: Choice<'back'>;
  backMargin: number;
  grooveDepth: number;
  grooveOffset: number;
  /** How far a rebated back reaches into the thickness of the boards round it. */
  rebateWidth: number;
  backClearance: number;
  shelves: number;
  shelfType: Choice<'shelfType'>;
  shelfClearance: number;
  shelfSetback: number;
  /** How far behind the front a drawer behind a door stands, clear of the door. */
  innerSetback: number;
  doors: number;
  doorMount: Choice<'doorMount'>;
  reveal: number;
  doorGap: number;
  /** A fixed front over part of the opening, for a corner. Nothing divides the inside. */
  blind: Choice<'blind'>;
  /** From the outer face of the box to the free edge of the blind front. */
  blindWidth: number;
  blindMount: Choice<'blindMount'>;
  /** Height of the adjustable legs the box stands on, part of H; 0 for none. */
  legs: number;
  /** With legs: whether the sides end at the bottom or reach the floor. */
  base: Base;
  /** With sides to the floor: from the front of the box to the front of the plinth. */
  plinthSetback: number;
  /** The board of drawers made of board; 0 for the same as the body. */
  Td: number;
  /**
   * Height from the floor to the joint of a box made of two bodies, one on the other:
   * cut sides and a double top. 0 for one body.
   */
  split: number;
}

export type NumericParam = {
  [K in keyof CarcassParams]: CarcassParams[K] extends number ? K : never;
}[keyof CarcassParams];

// The only place construction numbers live.
export const FACTORY_CABINET: Readonly<CarcassParams> = {
  W: 600,
  H: 720,
  D: 560,
  T: 18,
  Tf: 18,
  Tb: 3,
  joint: 'sidesThrough',
  topStyle: 'panel',
  railDepth: 100,
  back: 'overlay',
  backMargin: 0,
  grooveDepth: 8,
  grooveOffset: 16,
  rebateWidth: 8,
  backClearance: 1,
  shelves: 1,
  shelfType: 'adjustable',
  shelfClearance: 1,
  shelfSetback: 20,
  innerSetback: 10,
  doors: 1,
  doorMount: 'overlay',
  reveal: 2,
  doorGap: 3,
  blind: 'none',
  blindWidth: 300,
  blindMount: 'flush',
  legs: 0,
  base: 'legs',
  plinthSetback: 50,
  Td: 0,
  split: 0,
};

/** How much of the front of the carcass is taken by what stands inside it. */
const insideFront = (p: CarcassParams) => {
  const inset = p.doorMount === 'inset' && (p.doors > 0 || p.blind !== 'none');
  return inset ? p.Tf : blindBehind(p) ? p.T : 0;
};

/**
 * How far behind the front the template's shelves end. A removable one stands back
 * by the setback; a fixed one reaches the front, unless something is hung inside
 * it, behind which it keeps the setback too.
 */
export const shelfStandsBack = (p: CarcassParams) =>
  p.shelfType === 'adjustable' || insideFront(p) > 0 ? p.shelfSetback : 0;

export const BASES = ['legs', 'sides'] as const;
export type Base = (typeof BASES)[number];

/** Sides running down past the bottom to the floor, with the plinth between them. */
export const sidesToFloor = (p: { legs: number; base: Base }) => p.legs > 0 && p.base === 'sides';

/** Where the joint of a split box is, in box coordinates; null for one body. */
export const splitAt = (p: { split?: number; legs: number }) =>
  p.split !== undefined && p.split > 0 ? p.split - p.legs : null;

/**
 * The plinth setback that goes with a base. Sides to the floor have their plinth flush
 * with the front edge of the sides (the fronts stand proud of it by their thickness);
 * legs have it set back. A setback chosen by hand is kept.
 */
export const setbackFor = (base: Base, setback: number) =>
  base === 'sides' && setback === FACTORY_CABINET.plinthSetback
    ? 0
    : base === 'legs' && setback === 0
      ? FACTORY_CABINET.plinthSetback
      : setback;

/** The plinth board between sides that reach the floor. */
export const ownPlinth = ({
  W,
  D,
  T,
  legs,
  plinthSetback,
}: {
  W: number;
  D: number;
  T: number;
  legs: number;
  plinthSetback: number;
}): Board => ({
  id: 'own-plinth',
  role: 'plinth',
  material: 'carcass',
  position: { x: T, y: -legs, z: D - plinthSetback - T },
  size: { x: W - 2 * T, y: legs, z: T },
  thicknessAxis: 'z',
  grainAxis: 'x',
  banded: [],
});

/** As tall as the legs the plinth is made to cover. */
export const DEFAULT_LEGS = 100;

/**
 * The box without its legs, which is what the boards are measured from: they have
 * their origin at its underside. Harmless to apply twice.
 */
export const bodyOf = <P extends { H: number; legs: number }>(p: P): P =>
  p.legs > 0 ? { ...p, H: p.H - p.legs, legs: 0 } : p;

/** The side a door hangs on: as set, or outwards, so that a pair opens apart. */
export const hingeOf = (door: Board, width: number): 'left' | 'right' =>
  door.hinge ?? (door.position.x + door.size.x / 2 > width / 2 + 1 ? 'right' : 'left');

export const HAS_GRAIN: Record<MaterialSlot, boolean> = { carcass: true, front: true, back: false };

export type CabinetReason = 'positive' | 'nonNegative' | 'doors' | 'noRoom' | 'groove' | 'setback' | 'shelves' | 'rails' | 'split';

export interface CabinetError {
  field: NumericParam;
  reason: CabinetReason;
}

const POSITIVE: NumericParam[] = ['W', 'H', 'D', 'T', 'Tf', 'Tb', 'railDepth'];

export function validateCabinet(p: CarcassParams): CabinetError[] {
  const errors: CabinetError[] = [];
  const fail = (field: NumericParam, reason: CabinetReason) => errors.push({ field, reason });

  for (const field of Object.keys(p) as (keyof CarcassParams)[]) {
    const value = p[field];
    if (typeof value !== 'number') continue;
    if (POSITIVE.includes(field as NumericParam)) {
      if (!(value > 0)) fail(field as NumericParam, 'positive');
    } else if (!(value >= 0)) fail(field as NumericParam, 'nonNegative');
  }
  if (!Number.isInteger(p.shelves)) fail('shelves', 'shelves');
  if (![0, 1, 2].includes(p.doors)) fail('doors', 'doors');
  if (errors.length > 0) return errors;

  if (p.back === 'groove' && p.grooveDepth >= p.T) fail('grooveDepth', 'groove');
  if (p.back === 'rebate' && p.rebateWidth >= p.T) fail('rebateWidth', 'groove');
  // Shelves must stop short of whatever stands inside the front of the carcass.
  if (p.shelfSetback < insideFront(p)) fail('shelfSetback', 'setback');
  if (p.shelves * p.T >= bodyOf(p).H - 2 * p.T && p.shelves > 0) fail('shelves', 'shelves');
  if (p.topStyle === 'rails' && 2 * p.railDepth > carcassDepth(p)) fail('railDepth', 'rails');
  const joint = splitAt(p);
  if (joint !== null) {
    const { H } = bodyOf(p);
    // Each body needs room for its own top and bottom, and its shelves.
    const room = (inside: number) => inside - 2 * p.T - p.shelves * p.T;
    if (p.blind !== 'none' || room(joint) <= 0 || room(H - joint) <= 0) fail('split', 'split');
  }
  if (errors.length > 0) return errors;

  // Whatever the cause, a board that has no size cannot be cut.
  for (const board of boards(p)) {
    if (Object.values(board.size).some((v) => v <= 0)) {
      const field = board.size.x <= 0 ? 'W' : board.size.y <= 0 ? 'H' : 'D';
      return [{ field, reason: 'noRoom' }];
    }
  }
  return errors;
}

export const carcassDepth = (p: CarcassParams) => (p.back === 'overlay' ? p.D - p.Tb : p.D);

/** A blind front inside the carcass, with the door closing over its edge. */
export const blindBehind = (p: CarcassParams) =>
  p.blind !== 'none' && p.blindMount === 'behind' && p.doorMount === 'overlay';

/**
 * From the outer face on the blind side to where the first door starts: past a
 * blind front in the same plane, or over one behind as a door covers a side.
 */
export const doorFromBlind = (p: CarcassParams) =>
  blindBehind(p) ? p.blindWidth - p.T + p.reveal : p.blindWidth + p.doorGap;

function boards(p: CarcassParams): Board[] {
  const { W, D, T, Tf, Tb } = p;
  const { H } = bodyOf(p);
  const Dc = carcassDepth(p);
  const rear = D - Dc;
  const result: Board[] = [];
  const add = (
    id: string,
    role: BoardRole,
    position: [number, number, number],
    size: [number, number, number],
    thicknessAxis: Axis,
    grainAxis: Axis,
    banded: Face[],
    material: MaterialSlot = 'carcass',
  ) =>
    result.push({
      id,
      role,
      material,
      position: { x: position[0], y: position[1], z: position[2] },
      size: { x: size[0], y: size[1], z: size[2] },
      thicknessAxis,
      grainAxis,
      banded,
    });

  // With a plinth the sides are always outermost, the top and bottom between them.
  const sidesThrough = p.joint === 'sidesThrough' || p.legs > 0;
  const down = sidesToFloor(p);
  const sideY = down ? -p.legs : sidesThrough ? 0 : T;
  const sideTop = sidesThrough ? H : H - T;
  const joint = splitAt(p);
  // One body, or two: from the underside of the lower to the top of the upper.
  const bodies = joint === null
    ? [{ suffix: '', low: sideY, high: sideTop, floor: T, ceiling: H - T }]
    : [
        { suffix: '', low: sideY, high: sidesThrough ? joint : joint - T, floor: T, ceiling: joint - T },
        { suffix: '-upper', low: sidesThrough ? joint : joint + T, high: sideTop, floor: joint + T, ceiling: H - T },
      ];
  for (const body of bodies) {
    add(`side-left${body.suffix}`, 'side', [0, body.low, rear], [T, body.high - body.low, Dc], 'x', 'y', ['+z']);
    add(`side-right${body.suffix}`, 'side', [W - T, body.low, rear], [T, body.high - body.low, Dc], 'x', 'y', ['+z']);
  }

  const flatX = sidesThrough ? T : 0;
  const flatW = sidesThrough ? W - 2 * T : W;
  add('bottom', 'bottom', [flatX, 0, rear], [flatW, T, Dc], 'y', 'x', ['+z']);
  // The double top: the lower body's top, and the bottom of the upper.
  if (joint !== null) {
    add('top-lower', 'top', [flatX, joint - T, rear], [flatW, T, Dc], 'y', 'x', ['+z']);
    add('bottom-upper', 'bottom', [flatX, joint, rear], [flatW, T, Dc], 'y', 'x', ['+z']);
  }
  if (p.topStyle === 'panel') {
    add('top', 'top', [flatX, H - T, rear], [flatW, T, Dc], 'y', 'x', ['+z']);
  } else {
    const size: [number, number, number] = [flatW, T, p.railDepth];
    add('rail-front', 'rail', [flatX, H - T, D - p.railDepth], size, 'y', 'x', ['+z']);
    add('rail-rear', 'rail', [flatX, H - T, rear], size, 'y', 'x', []);
  }

  const grooved = p.back === 'groove';
  const shelfX = p.shelfType === 'adjustable' ? p.shelfClearance : 0;
  // Clear depth in front of the back.
  const Ds = grooved ? Dc - p.grooveOffset - Tb : p.back === 'rebate' ? Dc - Tb : Dc;
  const setback = shelfStandsBack(p);
  // The shelves are shared out evenly in each body.
  for (const body of bodies) {
    const spacing = (body.ceiling - body.floor - p.shelves * T) / (p.shelves + 1);
    for (let i = 0; i < p.shelves; i++) {
      const depth = Ds - setback;
      add(
        `shelf${body.suffix}-${i + 1}`,
        'shelf',
        [T + shelfX, body.floor + spacing * (i + 1) + T * i, D - setback - depth],
        [W - 2 * T - 2 * shelfX, T, depth],
        'y',
        'x',
        ['+z'],
      );
      // On pins: drilled for, and not screwed.
      if (p.shelfType === 'adjustable') result.at(-1)!.removable = true;
    }
  }

  // The back is cut at the joint of two bodies, each piece with its own body.
  const pieces = (low: number, high: number, lowerTop: number, upperBottom: number) =>
    joint === null
      ? [{ suffix: '', from: low, to: high }]
      : [
          { suffix: '', from: low, to: lowerTop },
          { suffix: '-upper', from: upperBottom, to: high },
        ];
  if (p.back === 'overlay') {
    const m = p.backMargin;
    for (const piece of pieces(m, H - m, joint ?? 0, joint ?? 0)) {
      add(`back${piece.suffix}`, 'back', [m, piece.from, 0], [W - 2 * m, piece.to - piece.from, Tb], 'z', 'y', [], 'back');
    }
  } else if (grooved || p.back === 'rebate') {
    // Let into the boards round it: in a slot, or flush with their rear edges.
    const into = grooved ? p.grooveDepth : p.rebateWidth;
    const inset = T - into + p.backClearance / 2;
    const extra = 2 * into - p.backClearance;
    const reach = into - p.backClearance / 2;
    const lowerTop = (joint ?? 0) - T + reach;
    const upperBottom = (joint ?? 0) + T - reach;
    for (const piece of pieces(inset, H - T + reach, lowerTop, upperBottom)) {
      add(
        `back${piece.suffix}`,
        'back',
        [inset, piece.from, grooved ? p.grooveOffset : 0],
        [W - 2 * T + extra, piece.to - piece.from, Tb],
        'z',
        'y',
        [],
        'back',
      );
    }
  }

  if (down) result.push(ownPlinth(p));

  const inset = p.doorMount === 'inset';
  const frame = inset ? T : 0;
  const front = inset ? D - Tf : D;
  const height = H - 2 * frame - 2 * p.reveal;
  /** The x of something measured from the blind side. */
  const fromBlind = (at: number, width: number) => (p.blind === 'right' ? W - at - width : at);

  if (p.blind !== 'none') {
    const edge: Face = p.blind === 'left' ? '+x' : '-x';
    if (blindBehind(p)) {
      const width = p.blindWidth - T;
      add(
        'blind',
        'blind',
        [fromBlind(T, width), T, D - T],
        [width, H - 2 * T, T],
        'z',
        'y',
        [edge],
      );
    } else {
      const width = p.blindWidth - frame - p.reveal;
      add(
        'blind',
        'blind',
        [fromBlind(frame + p.reveal, width), frame + p.reveal, front],
        [width, height, Tf],
        'z',
        'y',
        ['-x', '+x', '-y', '+y'],
        'front',
      );
    }
  }

  if (p.doors > 0) {
    const plain = frame + p.reveal;
    const left = p.blind === 'left' ? doorFromBlind(p) : plain;
    const right = W - (p.blind === 'right' ? doorFromBlind(p) : plain);
    const width = (right - left - (p.doors - 1) * p.doorGap) / p.doors;
    // Each body has its own doors, with the door gap across the joint.
    const rows = joint === null
      ? [{ suffix: '', y: frame + p.reveal, height }]
      : inset
        ? [
            { suffix: '', y: T + p.reveal, height: joint - 2 * T - 2 * p.reveal },
            { suffix: '-upper', y: joint + T + p.reveal, height: H - joint - 2 * T - 2 * p.reveal },
          ]
        : [
            { suffix: '', y: p.reveal, height: joint - p.doorGap / 2 - p.reveal },
            { suffix: '-upper', y: joint + p.doorGap / 2, height: H - joint - p.doorGap / 2 - p.reveal },
          ];
    for (const row of rows) {
      for (let i = 0; i < p.doors; i++) {
        add(
          `door${row.suffix}-${i + 1}`,
          'door',
          [left + i * (width + p.doorGap), row.y, front],
          [width, row.height, Tf],
          'z',
          'y',
          ['-x', '+x', '-y', '+y'],
          'front',
        );
      }
    }
  }
  return result;
}

export function buildCabinet(
  params: CarcassParams,
): { boards: Board[]; errors: [] } | { boards: null; errors: CabinetError[] } {
  const errors = validateCabinet(params);
  return errors.length > 0 ? { boards: null, errors } : { boards: boards(params), errors: [] };
}
