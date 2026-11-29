// The metal or glass front of an internal MERIVOBOX drawer, from the Blum
// catalogue 2024/2025, pages 258-259, 262 and 270-273. Bought and cut to length,
// not cut from board. Pure.
import { MERIVOBOX, type MerivoboxHeight } from './blum';
import type { CustomBoard, End, Placing } from './custom';

/** Height E takes a cross rail (gallery) or a full glass front; M and K have neither. */
export type InnerFront = 'rail' | 'full';

export type HardwareItem = 'frontPiece' | 'frontPieceGroove' | 'gallery' | 'glass';

/** How much narrower than the inside of the cabinet each piece is. */
export const FRONT_LESS: Record<HardwareItem, number> = {
  frontPiece: 126,
  frontPieceGroove: 126,
  gallery: 111,
  glass: 104,
};

export const GLASS_HEIGHT = 142.5;

/** Adds the front to an internal drawer, placed from its base. */
export function withInnerFront(
  custom: CustomBoard[],
  drawer: string,
  height: MerivoboxHeight,
  kind: InnerFront,
  newId: () => string,
): CustomBoard[] {
  const base = custom.find((b) => b.drawer === drawer && b.role === 'drawerBottom');
  if (!base || custom.some((b) => b.drawer === drawer && b.item)) return custom;
  const width = base.axes.x as { from: End; to: End };
  const floor = (base.axes.y as { at: { to: null; at: number; offset: number } }).at;
  const move = (end: End, by: number): End =>
    'length' in end ? end : { ...end, offset: end.offset + by };

  const piece = (
    item: HardwareItem,
    above: number,
    high: number,
    thickness: number,
  ): CustomBoard => {
    const narrower = (FRONT_LESS[item] - MERIVOBOX.widthLess) / 2;
    const y: Placing = {
      from: { ...floor, offset: floor.offset + above },
      to: { length: high },
    };
    return {
      id: newId(),
      role: 'panel',
      // Not "front": it stays in view when the doors are hidden.
      material: 'carcass',
      thicknessAxis: 'z',
      grainAxis: 'x',
      banded: [],
      axes: {
        x: { from: move(width.from, narrower), to: move(width.to, -narrower) },
        y,
        z: { at: { to: null, at: 1, offset: 0 }, grow: 'minus' },
      },
      thickness,
      hardware: true,
      inner: true,
      drawer,
      item,
    };
  };

  const side = MERIVOBOX.heights[height].side;
  const pieces =
    height !== 'E'
      ? [piece('frontPiece', 0, side, 12)]
      : kind === 'rail'
        ? [piece('frontPiece', 0, side, 12), piece('gallery', 170, 12, 12)]
        : [
            piece('frontPieceGroove', 0, side, 12),
            piece('glass', side - 20, GLASS_HEIGHT, 8),
          ];
  return [...custom, ...pieces];
}

/**
 * Gives every internal MERIVOBOX drawer its front, for boxes saved before there
 * were any. The ids are the same each time, so that a box compares equal to itself.
 */
export function completeInnerFronts(custom: CustomBoard[]): CustomBoard[] {
  const drawers = new Map<string, MerivoboxHeight>();
  for (const board of custom) {
    const height = /MERIVOBOX ([NMKE])\b/.exec(board.name ?? '')?.[1] as MerivoboxHeight | undefined;
    if (height && height !== 'N' && board.inner && board.drawer) drawers.set(board.drawer, height);
  }
  return [...drawers].reduce((list, [drawer, height]) => {
    let n = 0;
    return withInnerFront(list, drawer, height, 'rail', () => `${drawer}-front-${++n}`);
  }, custom);
}

