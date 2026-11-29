import type { BoardSize, Settings } from './types';

// The only place factory numbers live (PRD section 8).
export const FACTORY_SETTINGS: Readonly<Settings> = {
  algorithm: 'highs',
  maxLength: 2760,
  maxWidth: 2030,
  sawKerf: 3.2,
  trimAllowance: 10,
  subtractEdge: false,
  defaultEdgeThickness: 0.8,
  defaultEdgeLabel: null,
  minStripWidth: 70,
  shortStrips: false,
  shortStripRatio: 0.4,
  orderDecimals: 1,
  fitNarrower: true,
  minOffcut: 300,
};

/** Blockboard is sold smaller than chipboard. */
export const BLOCKBOARD: Readonly<BoardSize> = { length: 2500, width: 1250 };

const isBlockboard = (material: string) => /stolarsk|blockboard/i.test(material);

/** The size the boards of a material come in: its own, else by what it is. */
export function materialSize(settings: Settings, material: string): BoardSize {
  const own = settings.boardSizes?.[material];
  if (own) return own;
  return isBlockboard(material)
    ? BLOCKBOARD
    : { length: settings.maxLength, width: settings.maxWidth };
}

/** The longest and widest strip a board gives, in the direction the strip is ripped. */
export function boardSize(settings: Settings, crossCut: boolean, material: string) {
  const { length: maxLength, width: maxWidth } = materialSize(settings, material);
  return crossCut ? { length: maxWidth, width: maxLength } : { length: maxLength, width: maxWidth };
}
