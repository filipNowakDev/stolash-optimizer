// How many hinges a door takes. Pure.
//
// Blum's chart "Ilość zawiasów" (number of hinges by front height FH and front
// weight FG), drawn for a door 600 wide: such a door, or a wider one, takes the
// greater of what its height and its weight ask. A narrower one, being lighter
// than the chart supposes for its height, goes by its weight.
import type { Board } from './cabinet';
import type { Kind } from './finish';

/** Up to this height in mm, and this weight in kg, so many hinges. */
export const HINGE_CHART = [
  { hinges: 2, height: 750, weight: 6 },
  { hinges: 3, height: 1500, weight: 12 },
  { hinges: 4, height: 2100, weight: 17 },
  { hinges: 5, height: 2500, weight: 22 },
] as const;

/**
 * Working densities, kg per cubic metre, to estimate a door's weight by. They are
 * not from Blum, and a real board may differ by a good tenth either way.
 */
const DENSITY: Record<Kind, number> = {
  chipboard: 680,
  chipboardVeneer: 680,
  mdf: 760,
  mdfVeneer: 760,
  blockboard: 500,
  blockboardVeneer: 500,
  plywood: 650,
  solid: 700,
};

/** Without its handle; a glued-on panel is counted with it. */
export function doorWeight({ size, boardKind, milled }: Board): number {
  const density = DENSITY[boardKind ?? 'chipboard'];
  const glued = milled?.applied ? (milled.panel ?? 0) : 0;
  return (size.x * size.y * (size.z + glued) * density) / 1e9;
}

const most = HINGE_CHART[HINGE_CHART.length - 1]!;

const upTo = (value: number, by: 'height' | 'weight') =>
  (HINGE_CHART.find((row) => value <= row[by]) ?? most).hinges;

/** The width the chart's heights are meant for, mm; a door for a 600 cabinet is a few less. */
const CHART_WIDTH = 600;

export function hingeCount(height: number, weight = 0, width = CHART_WIDTH): number {
  const byHeight = upTo(height, 'height');
  const byWeight = upTo(weight, 'weight');
  if (width >= CHART_WIDTH - 10) return Math.max(byHeight, byWeight);
  // At most one fewer than the height asks, so that a tall leaf is still held
  // along its length and does not bow.
  return Math.max(byWeight, byHeight - 1, HINGE_CHART[0].hinges);
}

/** Taller or heavier than the chart goes. */
export const beyondChart = (height: number, weight: number) =>
  height > most.height || weight > most.weight;
