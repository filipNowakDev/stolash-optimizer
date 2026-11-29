// Adjustable legs a box stands on (docs/PRD-designer.md section 8). Pure.
//
// Box coordinates keep their origin at the underside of the box, so legs reach
// below zero. They are bought, not cut.
import { sidesToFloor, type Base, type Board } from './cabinet';
import { atBox, type CustomBoard, type CustomParams } from './custom';

const LEG = 40;
/** From the sides and the back to a leg. */
const INSET = 40;
/** From the face of the plinth back to a leg. */
const BEHIND_PLINTH = 50;
/** The widest span left between two pairs of legs. */
const SPAN = 800;

export function legsOf(params: {
  W: number;
  D: number;
  legs: number;
  base: Base;
  plinthSetback: number;
}): Board[] {
  const { W, D, legs, plinthSetback } = params;
  // Sides that reach the floor stand instead of legs.
  if (!(legs > 0) || sidesToFloor(params)) return [];
  const pairs = Math.max(2, Math.ceil((W - 2 * INSET) / SPAN) + 1);
  // In a shallow box the front row stands just clear of the rear one.
  const front = Math.max(INSET + LEG, D - plinthSetback - BEHIND_PLINTH - LEG);
  const rows = [INSET, Math.max(INSET, Math.min(front, D - LEG))];
  return Array.from({ length: pairs }, (_, i) => INSET + (i * (W - 2 * INSET - LEG)) / (pairs - 1))
    .flatMap((x) => rows.map((z) => ({ x, z })))
    .map(({ x, z }, i) => ({
      id: `leg-${i + 1}`,
      role: 'leg',
      material: 'carcass',
      position: { x, y: -legs, z },
      size: { x: LEG, y: legs, z: LEG },
      thicknessAxis: 'y',
      grainAxis: 'x',
      banded: [],
      hardware: true,
    }));
}

/**
 * Puts a custom box on legs, or takes them off. A wardrobe's own fixed plinth
 * gives way to them: it goes, and the bottom comes down level with the ends of
 * the sides.
 */
export function setLegs(
  params: CustomParams,
  boards: CustomBoard[],
  legs: number,
  base: CustomParams['base'] = params.base,
): { params: CustomParams; boards: CustomBoard[] } {
  const plinth = boards.find((b) => b.id === 'plinth');
  const replace = legs > 0 && plinth && boards.some((b) => b.id === 'bottom');
  return {
    params: { ...params, legs, base },
    boards: replace
      ? boards
          .filter((b) => b !== plinth)
          .map((b) =>
            b.id === 'bottom'
              ? { ...b, axes: { ...b.axes, y: { at: atBox(0), grow: 'plus' } } }
              : b,
          )
      : boards,
  };
}
