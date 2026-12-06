// The metal front, and over it the rail, of an internal REJS ULTRABOX drawer
// (leaflet page 3, items 3 and 4): bought as 1200 mm lengths and cut to LW - 98
// and LW - 85. Pure.
import type { CustomBoard, End, Placing } from './custom';
import { hasRail, ULTRABOX, type UltraboxHeight } from './rejs';

/** Adds the front pieces to an internal drawer, placed from its base. */
export function withUltraboxFront(
  custom: CustomBoard[],
  drawer: string,
  height: UltraboxHeight,
  newId: () => string,
): CustomBoard[] {
  const own = custom.filter((b) => b.drawer === drawer);
  if (own.some((b) => b.item)) return custom;
  const base = own.find((b) => b.role === 'drawerBottom');
  if (!base) return custom;
  const width = base.axes.x as { from: End; to: End };
  const floor = (base.axes.y as { at: { to: null; at: number; offset: number } }).at;
  const move = (end: End, by: number): End =>
    'length' in end ? end : { ...end, offset: end.offset + by };

  const piece = (item: 'ubFront' | 'ubRail', less: number, above: number, high: number): CustomBoard => {
    // Each is cut to the width inside, less its own amount, whatever the base is.
    const narrower = (less - ULTRABOX.baseLess) / 2;
    const y: Placing = { from: { ...floor, offset: floor.offset + above }, to: { length: high } };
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
      thickness: 12,
      hardware: true,
      inner: true,
      drawer,
      item,
    };
  };

  return [
    ...custom,
    piece('ubFront', ULTRABOX.frontLess, 0, ULTRABOX.frontHeight),
    ...(hasRail(height)
      ? [piece('ubRail', ULTRABOX.railLess, height - ULTRABOX.railHeight, ULTRABOX.railHeight)]
      : []),
  ];
}
