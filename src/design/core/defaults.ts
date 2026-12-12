// What new boxes and compositions start with (docs/PRD-designer.md section 8). Pure.
//
// They are copied into whatever is made, so changing them later leaves the
// designs already there alone.
import { setBack, type BackSpec, type BackStyle } from './back';
import { newBox, newCornerBox, newCustomBox, newOpenCabinet, type Box, type CustomBox } from './box';
import { DEFAULT_LEGS, FACTORY_CABINET, setbackFor, type Base, type CarcassParams } from './cabinet';
import { newComposition, type Composition } from './composition';
import type { Joint } from './drilling';
import type { Finish } from './finish';
import type { Handles } from './fronts';
import { setLegs } from './legs';
import { NO_PLINTH, type Plinth } from './plinth';
import { newWardrobe, type WardrobeNames } from './wardrobe';

export interface Defaults {
  T: number;
  Tf: number;
  Tb: number;
  /** 0 for the same as the body. */
  Td: number;
  back: BackStyle;
  reveal: number;
  doorGap: number;
  shelfClearance: number;
  shelfSetback: number;
  innerSetback: number;
  /** Whether new boxes stand on a plinth; the rest below applies once one does. */
  onLegs: boolean;
  legs: number;
  base: Base;
  plinthSetback: number;
  finish?: Finish;
  handles?: Handles;
  /** The plinth along a new composition. */
  plinth: Plinth;
  /** For the printed drawings. */
  joint: Joint;
  grid: boolean;
  /** Spare shelf holes above and below, to move shelves later. */
  pinAdjust: boolean;
}

export const FACTORY_DEFAULTS: Readonly<Defaults> = {
  T: FACTORY_CABINET.T,
  Tf: FACTORY_CABINET.Tf,
  Tb: FACTORY_CABINET.Tb,
  Td: FACTORY_CABINET.Td,
  back: FACTORY_CABINET.back,
  reveal: FACTORY_CABINET.reveal,
  doorGap: FACTORY_CABINET.doorGap,
  shelfClearance: FACTORY_CABINET.shelfClearance,
  shelfSetback: FACTORY_CABINET.shelfSetback,
  innerSetback: FACTORY_CABINET.innerSetback,
  onLegs: false,
  legs: DEFAULT_LEGS,
  base: FACTORY_CABINET.base,
  plinthSetback: FACTORY_CABINET.plinthSetback,
  plinth: NO_PLINTH,
  joint: 'confirmat',
  grid: true,
  pinAdjust: false,
};

/** Fills in what a stored or opened set of defaults lacks. */
export function completeDefaults(stored: unknown): Defaults {
  const given = (stored ?? {}) as Partial<Defaults>;
  return {
    ...FACTORY_DEFAULTS,
    ...given,
    plinth: { ...NO_PLINTH, ...given.plinth },
  };
}

/** The template's parameters with the defaults in them. */
function cabinet(d: Defaults): CarcassParams {
  return {
    ...FACTORY_CABINET,
    T: d.T,
    Tf: d.Tf,
    Tb: d.Tb,
    Td: d.Td,
    back: d.back,
    reveal: d.reveal,
    doorGap: d.doorGap,
    shelfClearance: d.shelfClearance,
    shelfSetback: d.shelfSetback,
    innerSetback: d.innerSetback,
    legs: d.onLegs ? d.legs : 0,
    base: d.base,
    plinthSetback: setbackFor(d.base, d.plinthSetback),
  };
}

export type Start = 'cabinet' | 'open' | 'custom' | 'wardrobe' | 'corner';

/** A box to start from, made with the defaults. */
export function startBox(kind: Start, id: string, names: WardrobeNames, d: Defaults): Box {
  const params = cabinet(d);
  const made = (): Box => {
    if (kind === 'cabinet') return newBox(id, params);
    if (kind === 'corner') return newCornerBox(id, params);
    if (kind === 'custom') return newCustomBox(id, params);
    if (kind === 'open') return newOpenCabinet(id, params);
    return wardrobe(id, names, params);
  };
  return {
    ...made(),
    ...(d.finish && { finish: structuredClone(d.finish) }),
    ...(d.handles && { handles: structuredClone(d.handles) }),
  };
}

/** The wardrobe is drawn with an overlaid back and its own plinth; both may give way. */
function wardrobe(id: string, names: WardrobeNames, params: CarcassParams): CustomBox {
  let box = newWardrobe(id, names, params);
  if (params.back !== FACTORY_CABINET.back) {
    const spec: BackSpec =
      params.back === 'overlay'
        ? { style: 'overlay', margin: params.backMargin }
        : params.back === 'rebate'
          ? { style: 'rebate', width: params.rebateWidth }
          : params.back === 'groove'
            ? { style: 'groove', offset: params.grooveOffset, depth: params.grooveDepth }
            : { style: 'none' };
    box = { ...box, boards: setBack(box.params, box.boards, spec) };
  }
  return params.legs > 0 ? { ...box, ...setLegs(box.params, box.boards, params.legs) } : box;
}

export function startComposition(id: string, { plinth }: Defaults): Composition {
  const empty = newComposition(id);
  const usual = JSON.stringify(plinth) === JSON.stringify(NO_PLINTH);
  return usual ? empty : { ...empty, plinth: structuredClone(plinth) };
}
