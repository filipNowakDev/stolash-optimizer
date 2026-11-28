// The carcass template (docs/PRD-designer.md sections 4-6). Pure: no DOM, no 3D library.

export type Axis = 'x' | 'y' | 'z';
export type Face = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';
export type Vector = Record<Axis, number>;

export type BoardRole = 'side' | 'top' | 'bottom' | 'rail' | 'shelf' | 'back' | 'door';
export type MaterialSlot = 'carcass' | 'front' | 'back';

export interface Board {
  /** Stable across regeneration, e.g. "side-left", "shelf-2". */
  id: string;
  role: BoardRole;
  material: MaterialSlot;
  /** Minimum corner. */
  position: Vector;
  size: Vector;
  thicknessAxis: Axis;
  grainAxis: Axis;
  /** Narrow faces only. */
  banded: Face[];
}

export const CHOICES = {
  joint: ['sidesThrough', 'topBottomThrough'],
  topStyle: ['panel', 'rails'],
  back: ['overlay', 'groove', 'none'],
  shelfType: ['adjustable', 'fixed'],
  doorMount: ['overlay', 'inset'],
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
  backClearance: number;
  shelves: number;
  shelfType: Choice<'shelfType'>;
  shelfClearance: number;
  shelfSetback: number;
  doors: number;
  doorMount: Choice<'doorMount'>;
  reveal: number;
  doorGap: number;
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
  backClearance: 1,
  shelves: 1,
  shelfType: 'adjustable',
  shelfClearance: 1,
  shelfSetback: 20,
  doors: 1,
  doorMount: 'overlay',
  reveal: 2,
  doorGap: 3,
};

export const HAS_GRAIN: Record<MaterialSlot, boolean> = { carcass: true, front: true, back: false };

export type CabinetReason = 'positive' | 'nonNegative' | 'doors' | 'noRoom' | 'groove' | 'setback' | 'shelves' | 'rails';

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
  if (p.doors > 0 && p.doorMount === 'inset' && p.shelfSetback < p.Tf) fail('shelfSetback', 'setback');
  if (p.shelves * p.T >= p.H - 2 * p.T && p.shelves > 0) fail('shelves', 'shelves');
  if (p.topStyle === 'rails' && 2 * p.railDepth > carcassDepth(p)) fail('railDepth', 'rails');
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

const carcassDepth = (p: CarcassParams) => (p.back === 'overlay' ? p.D - p.Tb : p.D);

function boards(p: CarcassParams): Board[] {
  const { W, H, D, T, Tf, Tb } = p;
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

  const sidesThrough = p.joint === 'sidesThrough';
  const sideY = sidesThrough ? 0 : T;
  const sideH = sidesThrough ? H : H - 2 * T;
  add('side-left', 'side', [0, sideY, rear], [T, sideH, Dc], 'x', 'y', ['+z']);
  add('side-right', 'side', [W - T, sideY, rear], [T, sideH, Dc], 'x', 'y', ['+z']);

  const flatX = sidesThrough ? T : 0;
  const flatW = sidesThrough ? W - 2 * T : W;
  add('bottom', 'bottom', [flatX, 0, rear], [flatW, T, Dc], 'y', 'x', ['+z']);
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
  const Ds = grooved ? Dc - p.grooveOffset - Tb : Dc;
  const spacing = (H - 2 * T - p.shelves * T) / (p.shelves + 1);
  for (let i = 0; i < p.shelves; i++) {
    const depth = Ds - p.shelfSetback;
    add(
      `shelf-${i + 1}`,
      'shelf',
      [T + shelfX, T + spacing * (i + 1) + T * i, D - p.shelfSetback - depth],
      [W - 2 * T - 2 * shelfX, T, depth],
      'y',
      'x',
      ['+z'],
    );
  }

  if (p.back === 'overlay') {
    const m = p.backMargin;
    add('back', 'back', [m, m, 0], [W - 2 * m, H - 2 * m, Tb], 'z', 'y', [], 'back');
  } else if (grooved) {
    const inset = T - p.grooveDepth + p.backClearance / 2;
    const extra = 2 * p.grooveDepth - p.backClearance;
    add(
      'back',
      'back',
      [inset, inset, p.grooveOffset],
      [W - 2 * T + extra, H - 2 * T + extra, Tb],
      'z',
      'y',
      [],
      'back',
    );
  }

  if (p.doors > 0) {
    const inset = p.doorMount === 'inset';
    const frame = inset ? T : 0;
    const width = (W - 2 * frame - 2 * p.reveal - (p.doors - 1) * p.doorGap) / p.doors;
    const height = H - 2 * frame - 2 * p.reveal;
    for (let i = 0; i < p.doors; i++) {
      add(
        `door-${i + 1}`,
        'door',
        [frame + p.reveal + i * (width + p.doorGap), frame + p.reveal, inset ? D - Tf : D],
        [width, height, Tf],
        'z',
        'y',
        ['-x', '+x', '-y', '+y'],
        'front',
      );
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
