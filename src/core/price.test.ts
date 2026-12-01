// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { typeKey } from './boardTypes';
import { calculateVersions } from './job';
import { decodeFile, parseRows, proposeMap, readTable, suggestGrainLock } from './parse';
import { estimate, estimateResult, quantitiesOf, type Quantities } from './price';
import { FACTORY_SETTINGS } from './settings';
import type { Settings } from './types';

// Without the board trim, which boardTrim.test.ts covers.
const settings: Settings = { ...FACTORY_SETTINGS, trimBoardEdge: false };

/**
 * A wholesaler's invoice: 7 boards LF Y121 FS01 18 mm 2800 × 2070 at 230.00 gross, cutting 93 m at
 * 6.03, edge banding 82 m at 6.52, edge tape 98 m at 2.51, VAT 23 %. Net 2,399.52, VAT 551.89,
 * gross 2,951.41. Meters of work and tape are billed rounded up to a whole meter.
 */
const INVOICE: Quantities = {
  boards: [{ material: 'LF Y121 FS01 biała ciepła gładka', thickness: 18, count: 7 }],
  cutting: 92_400, // 92.4 m, billed as 93
  banding: 81_600, // 81.6 m, billed as 82; the tape is 81.6 × 1.195 = 97.5 m, billed as 98
};

describe('price estimate, calibrated on an invoice', () => {
  const e = estimate(INVOICE, settings);
  const line = (id: string) => e.lines.find((l) => l.id === id)!;

  it('bills the invoice`s quantities', () => {
    expect(line('boards')).toMatchObject({ quantity: 7, unit: 'pcs', unitGross: 230 });
    expect(line('cutting')).toMatchObject({ quantity: 93, exact: 92.4, unit: 'm', unitGross: 6.03 });
    expect(line('banding')).toMatchObject({ quantity: 82, unit: 'm', unitGross: 6.52 });
    expect(line('tape')).toMatchObject({ quantity: 98, unit: 'm', unitGross: 2.51 });
  });

  it('prices every line as the invoice does, to the grosz', () => {
    expect(line('boards')).toMatchObject({ gross: 1610, net: 1308.94 });
    expect(line('cutting')).toMatchObject({ gross: 560.79, net: 455.93 });
    expect(line('banding')).toMatchObject({ gross: 534.64, net: 434.67 });
    expect(line('tape')).toMatchObject({ gross: 245.98, net: 199.98 });
  });

  it('comes to the invoice`s total: net 2,399.52, VAT 551.89, gross 2,951.41', () => {
    expect(e.net).toBe(2399.52);
    expect(e.vat).toBe(551.89);
    expect(e.gross).toBe(2951.41);
  });
});

describe('price estimate rules', () => {
  const quantities = (over: Partial<Quantities> = {}): Quantities => ({
    boards: [{ material: 'Dąb', thickness: 18, count: 2 }],
    cutting: 10_000,
    banding: 20_000,
    ...over,
  });

  it('adds a line for what there is and none for what there is not', () => {
    const none = estimate({ boards: [], cutting: 0, banding: 0 }, settings);
    expect(none).toEqual({ lines: [], net: 0, vat: 0, gross: 0 });
    const boardsOnly = estimate(quantities({ cutting: 0, banding: 0 }), settings);
    expect(boardsOnly.lines.map((l) => l.id)).toEqual(['boards']);
  });

  it('does not bill a whole meter more for a meter that is exactly whole', () => {
    // 93 m of cuts is 93, and so is 93 m written as the sum of floating point lengths.
    const sum = Array.from({ length: 31 }, () => 3_000).reduce((a, b) => a + b, 0);
    expect(estimate(quantities({ cutting: sum }), settings).lines.find((l) => l.id === 'cutting')!.quantity).toBe(93);
    expect(estimate(quantities({ cutting: 93_001 }), settings).lines.find((l) => l.id === 'cutting')!.quantity).toBe(94);
  });

  it('bills exact meters when asked', () => {
    const e = estimate(quantities({ cutting: 92_400 }), { ...settings, billWholeMeters: false });
    const cutting = e.lines.find((l) => l.id === 'cutting')!;
    expect(cutting.quantity).toBe(92.4);
    expect(cutting.gross).toBe(557.17); // 92.4 × 6.03 = 557.172
  });

  it('prices a material by its own board price, else by the usual one', () => {
    const e = estimate(
      quantities({
        boards: [
          { material: 'Dąb', thickness: 18, count: 2 },
          { material: 'Buk', thickness: 18, count: 3 },
        ],
      }),
      { ...settings, boardPrices: { Buk: 310 } },
    );
    const boards = e.lines.filter((l) => l.id === 'boards');
    expect(boards.map((l) => [l.material, l.unitGross, l.gross])).toEqual([
      ['Dąb', 230, 460],
      ['Buk', 310, 930],
    ]);
  });

  it('adds up the nets of the lines, as an invoice does, not the total divided by the VAT rate', () => {
    // One board, 1 m of cutting, 1 m of banding (and 2 m of tape): the lines' nets add up to
    // 201.27, but 247.57 divided by 1.23 is 201.28.
    const e = estimate(
      { boards: [{ material: 'Dąb', thickness: 18, count: 1 }], cutting: 1_000, banding: 1_000 },
      settings,
    );
    expect(e.gross).toBe(247.57);
    expect(e.net).toBe(201.27);
    expect(e.vat).toBe(46.3);
  });

  it('takes no VAT off at a rate of nought', () => {
    const e = estimate(quantities(), { ...settings, vat: 0 });
    expect(e.net).toBe(e.gross);
    expect(e.vat).toBe(0);
  });

  it('adds the tape allowance to the tape, not to the banding', () => {
    const e = estimate(quantities({ banding: 100_000 }), { ...settings, tapeAllowance: 10 });
    expect(e.lines.find((l) => l.id === 'banding')!.quantity).toBe(100);
    expect(e.lines.find((l) => l.id === 'tape')!.quantity).toBe(110);
  });

  it('is a number of whole groszy however the lines add up', () => {
    const e = estimate(quantities({ cutting: 12_345, banding: 6_789 }), settings);
    for (const n of [e.net, e.vat, e.gross, ...e.lines.flatMap((l) => [l.net, l.gross])])
      expect(Math.abs(n * 100 - Math.round(n * 100))).toBeLessThan(1e-6);
    expect(e.net + e.vat).toBeCloseTo(e.gross, 6);
  });
});

describe('price estimate of a version of the job', () => {
  const bytes = readFileSync(new URL('./testdata/lista-formatek.csv', import.meta.url));
  const table = readTable(decodeFile(new Uint8Array(bytes).buffer).text);
  const { parts } = parseRows(table, proposeMap(table, null).map);
  const grain = Object.fromEntries(parts.map((p) => [p.material, suggestGrainLock(p.material)]));
  const versions = calculateVersions(parts, { ...settings, algorithm: 'optimized' }, grain, {});

  it('prices every version, from its boards, wholesaler cuts and banding', () => {
    for (const v of versions) {
      const q = quantitiesOf(v, settings);
      expect(q.boards.reduce((sum, b) => sum + b.count, 0)).toBe(v.metrics.boards);
      expect(q.cutting).toBeCloseTo(v.metrics.cutLength, 6);
      expect(q.banding).toBeCloseTo(v.metrics.banding, 6);
      expect(estimateResult(v, settings).gross).toBeGreaterThan(0);
    }
  });

  it('counts the cuts of whole elements and short strips in the cutting line', () => {
    for (const v of versions) {
      const cuts = v.metrics.cuts;
      expect(quantitiesOf(v, settings).cutting).toBeCloseTo(cuts.strips + cuts.short + cuts.whole, 6);
    }
  });

  it('charges the version where the wholesaler cuts everything for those cuts, and for no cut of yours', () => {
    const all = versions.find((v) => v.allByWholesaler)!;
    const usual = versions[0]!;
    expect(quantitiesOf(all, settings).cutting).toBeGreaterThan(quantitiesOf(usual, settings).cutting);
    expect(all.metrics.ownLength).toBe(0);
  });

  it('charges a board type bought whole for its boards only: no cutting, no banding', () => {
    const v = versions[0]!;
    const types = [...new Set(v.boards.map((b) => typeKey(b.material, b.thickness)))];
    const everything = quantitiesOf(v, settings, types);
    expect(everything.cutting).toBe(0);
    expect(everything.banding).toBe(0);
    expect(everything.boards.reduce((sum, b) => sum + b.count, 0)).toBe(v.metrics.boards);
    const e = estimateResult(v, settings, types);
    expect(e.lines.every((l) => l.id === 'boards')).toBe(true);
  });

  it('prices one type bought whole and the rest ordered cut', () => {
    const v = versions[0]!;
    const types = [...new Set(v.boards.map((b) => typeKey(b.material, b.thickness)))];
    if (types.length < 2) return;
    const part = quantitiesOf(v, settings, [types[0]!]);
    const full = quantitiesOf(v, settings);
    expect(part.cutting).toBeLessThan(full.cutting);
    expect(part.boards).toEqual(full.boards);
  });
});
