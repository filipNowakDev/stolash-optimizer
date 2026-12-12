// A saved box (docs/PRD-designer.md section 8). Pure.
import type { Finish } from './finish';
import type { FrontOptions, Handles } from './fronts';
import type { SidePanels } from './panels';
import { buildCabinet, FACTORY_CABINET, type Board, type CarcassParams } from './cabinet';
import { buildCustom, carcassBoards, type CustomBoard, type CustomParams } from './custom';

interface Common {
  schemaVersion: 1;
  id: string;
  /** Prefixes the part names. Needed to save. */
  name: string;
  /** What it is made of; absent, not decided. */
  finish?: Finish;
  handles?: Handles;
  /** Finished ends put on the outside. */
  panels?: SidePanels;
  /** Fronts that differ from the rest, by board id. */
  fronts?: Record<string, FrontOptions>;
}

export interface CarcassBox extends Common {
  template: 'carcass';
  params: CarcassParams;
}

export interface CustomBox extends Common {
  template: 'custom';
  params: CustomParams;
  boards: CustomBoard[];
}

export type Box = CarcassBox | CustomBox;

export const newBox = (id: string, start: Readonly<CarcassParams> = FACTORY_CABINET): CarcassBox => ({
  schemaVersion: 1,
  id,
  name: '',
  template: 'carcass',
  params: { ...start },
});

/** A corner cupboard: part of the front is blind, to hide behind the neighbouring run. */
export const newCornerBox = (id: string, start: Readonly<CarcassParams> = FACTORY_CABINET): CarcassBox => ({
  ...newBox(id),
  params: { ...start, W: 1100, blind: 'left', blindWidth: 600 },
});

const outline = (p: CarcassParams | CustomParams): CustomParams => ({
  W: p.W,
  H: p.H,
  D: p.D,
  T: p.T,
  Tf: p.Tf,
  Tb: p.Tb,
  reveal: p.reveal,
  doorGap: p.doorGap,
  shelfClearance: p.shelfClearance,
  shelfSetback: p.shelfSetback,
  innerSetback: p.innerSetback,
  legs: p.legs,
  base: p.base,
  plinthSetback: p.plinthSetback,
  Td: p.Td,
  split: 'split' in p ? p.split : 0,
});

export const newCustomBox = (id: string, start: Readonly<CarcassParams> = FACTORY_CABINET): CustomBox => ({
  schemaVersion: 1,
  id,
  name: '',
  template: 'custom',
  params: outline(start),
  boards: [],
});

/** One way: a custom box no longer follows the template's choices. */
export const toCustom = (box: CarcassBox, id: string): CustomBox => ({
  ...box,
  id,
  template: 'custom',
  params: outline(box.params),
  boards: carcassBoards(box.params),
});

/** A carcass with a back and nothing in it, ready to be divided on the drawing board. */
export const newOpenCabinet = (id: string, start: Readonly<CarcassParams> = FACTORY_CABINET): CustomBox => ({
  ...newCustomBox(id, start),
  boards: carcassBoards({ ...start, shelves: 0, doors: 0 }),
});

export function buildBox(box: Box): { boards: Board[] | null; errors: unknown[] } {
  return box.template === 'carcass'
    ? buildCabinet(box.params)
    : buildCustom(box.params, box.boards);
}

/** Whether the two hold the same design, whatever their ids. */
export const sameDesign = (a: Box, b: Box) =>
  JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' });
