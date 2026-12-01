// A price estimate from the prices in the settings (PRD section 13a). Pure.
//
// Four kinds of line, as on a wholesaler's invoice: the boards, the wholesaler's cutting by the
// meter, the edge banding (the work) by the meter, and the edge tape (the material) by the meter.
// Unit prices include VAT. A line is its quantity times its price, to the grosz; its net is that
// divided by the VAT rate, to the grosz; the total is the sum of the lines. Done that way it
// reproduces an invoice to the grosz.
import { banding } from './banding';
import { boardTypes, typeKey } from './boardTypes';
import { WHOLE } from './boards';
import type { Result } from './job';
import type { Settings } from './types';

export interface PriceLine {
  id: 'boards' | 'cutting' | 'banding' | 'tape';
  /** Which board type, for a boards line. */
  material?: string;
  thickness?: number | null;
  /** What is billed: boards, or meters (rounded up to a whole meter when the setting says so). */
  quantity: number;
  /** The meters before rounding; the same as `quantity` for boards. */
  exact: number;
  unit: 'pcs' | 'm';
  /** Per unit, with VAT. */
  unitGross: number;
  net: number;
  gross: number;
}

export interface Estimate {
  lines: PriceLine[];
  net: number;
  vat: number;
  gross: number;
}

/** What a job needs, before it has a price. */
export interface Quantities {
  boards: { material: string; thickness: number | null; count: number }[];
  /** The wholesaler's cuts, mm. */
  cutting: number;
  /** Edge banding, mm. */
  banding: number;
}

const grosz = (value: number) => Math.round(value * 100 + 1e-9) / 100;

export const boardPrice = (settings: Settings, material: string) =>
  settings.boardPrices?.[material] ?? settings.priceBoard;

/** The estimate for these quantities. Nothing of a kind, no line of that kind. */
export function estimate(q: Quantities, settings: Settings): Estimate {
  const lines: PriceLine[] = [];
  const rate = 1 + settings.vat / 100;
  const add = (line: Omit<PriceLine, 'net' | 'gross'>) => {
    const gross = grosz(line.quantity * line.unitGross);
    lines.push({ ...line, gross, net: grosz(gross / rate) });
  };
  const meters = (mm: number) => {
    const exact = mm / 1000;
    // A hair under a whole meter is a whole meter: floating point must not add one.
    return { exact, quantity: settings.billWholeMeters ? Math.ceil(exact - 1e-9) : exact };
  };

  for (const { material, thickness, count } of q.boards) {
    if (count <= 0) continue;
    add({ id: 'boards', material, thickness, quantity: count, exact: count, unit: 'pcs', unitGross: boardPrice(settings, material) });
  }
  const cutting = meters(q.cutting);
  if (cutting.quantity > 0) add({ id: 'cutting', ...cutting, unit: 'm', unitGross: settings.priceCutting });
  const banded = meters(q.banding);
  if (banded.quantity > 0) add({ id: 'banding', ...banded, unit: 'm', unitGross: settings.priceBanding });
  const tape = meters(q.banding * (1 + settings.tapeAllowance / 100));
  if (tape.quantity > 0) add({ id: 'tape', ...tape, unit: 'm', unitGross: settings.priceTape });

  const gross = grosz(lines.reduce((sum, l) => sum + l.gross, 0));
  const net = grosz(lines.reduce((sum, l) => sum + l.net, 0));
  return { lines, net, vat: grosz(gross - net), gross };
}

/**
 * What a version needs. A board type bought whole and cut in the shop (`selfCut`, as the keys of
 * `typeKey`) is only a board to buy: the wholesaler neither cuts nor bands it.
 */
export function quantitiesOf(result: Result, settings: Settings, selfCut: string[] = []): Quantities {
  const types = boardTypes(result);
  const cut = (key: string) => !selfCut.includes(key);
  const ordered = (item: { material: string; thickness: number | null }) => cut(typeKey(item.material, item.thickness));
  // Banding is worked out again from what is ordered, as the result's own covers every type.
  const bands = banding(
    result.strips.filter(ordered),
    result.exceptions.filter((e) => !WHOLE.includes(e.reason) || ordered(e.part)),
    settings,
  );
  return {
    boards: types
      .filter((type) => type.boards.length > 0)
      .map(({ material, thickness, boards }) => ({ material, thickness, count: boards.length })),
    cutting: types.filter((type) => cut(type.key)).flatMap((type) => type.boards).reduce((sum, b) => sum + b.cutLength, 0),
    banding: bands.reduce((sum, b) => sum + b.strips + b.whole, 0),
  };
}

/** The estimate for a version of the job. */
export const estimateResult = (result: Result, settings: Settings, selfCut: string[] = []) =>
  estimate(quantitiesOf(result, settings, selfCut), settings);
