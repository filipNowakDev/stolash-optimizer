// The metal or glass front of an internal MERIVOBOX drawer, from the Blum
// catalogue 2024/2025, pages 258-259, 262 and 270-273. Bought and cut to length,
// not cut from board. Pure.
import { MERIVOBOX, type MerivoboxHeight } from './blum';
import type { CustomBoard, End, Placing } from './custom';
import type { InnerFront } from './drawerType';

export type HardwareItem = 'frontPiece' | 'frontPieceGroove' | 'gallery' | 'glass';
// BOXCAP is bought by drawer length, not cut to the cabinet, so it is not one of these.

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
  if (!base) return custom;
  const own = custom.filter((b) => b.drawer === drawer);
  // High internal drawers have BOXCAP sides; boxes saved without them get them.
  const caps =
    height === 'E' && !own.some((b) => b.item === 'boxcap') ? boxcaps(base, drawer, newId) : [];
  if (own.some((b) => b.item)) return caps.length > 0 ? [...custom, ...caps] : custom;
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
  // Measured from the base: the front goes with the metal sides, which start under it.
  const low = MERIVOBOX.sideAbove - MERIVOBOX.baseAbove;
  const pieces =
    height !== 'E'
      ? [piece('frontPiece', low, side, 12)]
      : kind === 'rail'
        ? [piece('frontPiece', low, side, 12), piece('gallery', 172, 12, 12)]
        : [
            piece('frontPieceGroove', low, side, 12),
            piece('glass', low + side - 20, GLASS_HEIGHT, 8),
          ];
  return [...custom, ...pieces, ...caps];
}

/**
 * The pair of panels closing the sides of a high drawer, on top of its metal sides
 * (catalogue pages 270-273).
 */
function boxcaps(base: CustomBoard, drawer: string, newId: () => string): CustomBoard[] {
  const width = base.axes.x as { from: End; to: End };
  const floor = (base.axes.y as { at: { to: null; at: number; offset: number } }).at;
  const long = (base.axes.z as { from: { length: number } }).from.length + MERIVOBOX.baseLess;
  const top = MERIVOBOX.sideAbove - MERIVOBOX.baseAbove + MERIVOBOX.heights.E.side;
  return (['from', 'to'] as const).map((end) => ({
    id: newId(),
    role: 'panel',
    material: 'carcass',
    thicknessAxis: 'x',
    grainAxis: 'z',
    banded: [],
    axes: {
      x: { at: width[end] as Exclude<End, { length: number }>, grow: end === 'from' ? 'minus' : 'plus' },
      y: {
        from: { ...floor, offset: floor.offset + top },
        to: { length: MERIVOBOX.highTop - top },
      },
      z: { from: { length: long }, to: { to: null, at: 1, offset: 0 } },
    },
    thickness: 12,
    hardware: true,
    inner: true,
    drawer,
    item: 'boxcap',
  }));
}
