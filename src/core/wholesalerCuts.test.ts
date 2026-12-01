// What the wholesaler cuts, in meters: every cut that frees a strip, a short strip or an element
// delivered cut to size from its board. The total has to be all of them.
import { describe, expect, it } from 'vitest';
import { cutBreakdown, layoutBoards, type Board, type Whole } from './boards';
import { calculateVersions } from './job';
import { FACTORY_SETTINGS } from './settings';
import type { Part, Settings, Strip, StripFlag } from './types';

// Lengths here are worked out by hand, without the board trim (tested in boardTrim.test.ts).
const settings: Settings = { ...FACTORY_SETTINGS, algorithm: 'optimized', trimBoardEdge: false };

function strip(width: number, orderLength: number, flags: StripFlag[] = [], material = 'Dąb'): Strip {
  return {
    groupKey: `${material}-${width}-${orderLength}`,
    material,
    thickness: 18,
    edgeL1: null,
    edgeL2: undefined,
    stripWidth: width,
    crossCut: false,
    orderLength,
    pieces: [],
    usedLength: orderLength,
    offcut: 0,
    flags,
  };
}

const whole = (length: number, width: number, quantity = 1, name = 'W'): Whole => ({
  part: { name, material: 'Dąb', thickness: 18, length, width, quantity, edges: {} },
  mayTurn: false,
});

const total = (boards: Board[]) => boards.reduce((sum, b) => sum + b.cutLength, 0);
const ofBlanks = (board: Board) => board.blanks.reduce((sum, b) => sum + b.cutLength, 0);

describe('the wholesaler`s cut meters', () => {
  // A board is 2760 × 2030. Two cuts free a 600 × 300 element: along the board and across.
  // Cross first (the full 2030 width), then along the 600 piece (300 long): 2030 + 600 = 2630.
  it('counts the cuts that free an element delivered cut to size', () => {
    const boards = layoutBoards([], settings, undefined, [whole(600, 300)]);
    expect(boards).toHaveLength(1);
    expect(boards[0]!.cutLength).toBe(2630);
    expect(boards[0]!.cuts).toBe(2);
    expect(cutBreakdown(boards, [])).toEqual({ strips: 0, short: 0, whole: 2630, trim: 0 });
  });

  it('counts the two cuts of a short strip: along it, and across to its length', () => {
    // 820 × 100: across the 2030 width at 820, then along it for 820? No: the shorter way is
    // the cut across the board (2030) and the cut along the strip (820).
    const strips = [strip(100, 820, ['short'])];
    const boards = layoutBoards(strips, settings);
    expect(boards[0]!.cutLength).toBe(2850);
    expect(cutBreakdown(boards, strips)).toEqual({ strips: 0, short: 2850, whole: 0, trim: 0 });
  });

  it('counts only one cut for a strip as long as the board', () => {
    const strips = [strip(100, 2760)];
    const boards = layoutBoards(strips, settings);
    expect(boards[0]!.cutLength).toBe(2760);
    expect(cutBreakdown(boards, strips)).toEqual({ strips: 2760, short: 0, whole: 0, trim: 0 });
  });

  it('adds up strips, short strips and elements, each counted once', () => {
    const strips = [strip(200, 2760), strip(150, 1200, ['short']), strip(100, 2760)];
    const boards = layoutBoards(strips, settings, undefined, [whole(500, 400, 3), whole(700, 250)]);
    const sources = cutBreakdown(boards, strips);
    expect(sources.strips).toBeGreaterThan(0);
    expect(sources.short).toBeGreaterThan(0);
    expect(sources.whole).toBeGreaterThan(0);
    expect(sources.strips + sources.short + sources.whole).toBeCloseTo(total(boards), 6);
    for (const board of boards) expect(ofBlanks(board)).toBeCloseTo(board.cutLength, 6);
  });

  it('puts no cut under a blank that is not there', () => {
    expect(cutBreakdown([], [])).toEqual({ strips: 0, short: 0, whole: 0, trim: 0 });
    expect(layoutBoards([], settings, undefined, [])).toEqual([]);
  });

  it('is the sum of its sources on random jobs of any mix', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let job = 0; job < 40; job++) {
      const strips = Array.from({ length: random(8) }, () => {
        const short = random(3) === 0;
        return strip(50 + random(300), short ? 300 + random(1500) : 2760, short ? ['short'] : []);
      });
      const wholes = Array.from({ length: random(6) }, (_, i) =>
        whole(200 + random(1200), 100 + random(600), 1 + random(3), `W${i}`),
      );
      const boards = layoutBoards(strips, settings, 20, wholes);
      const sources = cutBreakdown(boards, strips);
      expect(sources.strips + sources.short + sources.whole, `job ${job}`).toBeCloseTo(total(boards), 5);
      for (const board of boards) expect(ofBlanks(board), `job ${job}`).toBeCloseTo(board.cutLength, 5);
    }
  });
});

describe('through the whole calculation', () => {
  const part = (over: Partial<Part>): Part => ({
    name: 'P',
    material: 'Dąb',
    thickness: 18,
    length: 800,
    width: 300,
    quantity: 1,
    edges: {},
    ...over,
  });
  const banded = (...sides: ('left' | 'right' | 'top' | 'bottom')[]) =>
    Object.fromEntries(sides.map((s) => [s, { label: null, thickness: null }]));
  const parts: Part[] = [
    // One banded long edge: a strip.
    part({ name: 'Strip part', length: 800, width: 300, edges: banded('right') }),
    // Three banded edges: delivered cut to size.
    part({ name: 'Finished', length: 700, width: 400, quantity: 2, edges: banded('left', 'right', 'top') }),
  ];
  const run = (over: Partial<Settings> = {}) =>
    calculateVersions(parts, { ...settings, ...over }, { Dąb: true }, {});

  it('counts the elements cut to size in every version`s total', () => {
    for (const version of run()) {
      expect(version.exceptions.some((e) => e.reason === 'finishedPart')).toBe(true);
      expect(version.metrics.cuts.whole).toBeGreaterThan(0);
      expect(version.metrics.cuts.strips + version.metrics.cuts.short + version.metrics.cuts.whole).toBeCloseTo(
        version.metrics.cutLength,
        5,
      );
      expect(version.metrics.cutLength).toBeCloseTo(total(version.boards), 5);
    }
  });

  it('counts the short strips too, in the version that orders them', () => {
    const versions = run({ shortStrips: true, shortStripRatio: 1 });
    const short = versions.find((v) => v.strips.some((s) => s.flags.includes('short')));
    expect(short).toBeDefined();
    expect(short!.metrics.cuts.short).toBeGreaterThan(0);
    expect(short!.metrics.cutLength).toBeGreaterThanOrEqual(short!.metrics.cuts.short + short!.metrics.cuts.whole);
  });

  it('offers the short-strip version when strips are normally ordered full length', () => {
    const versions = run({ shortStrips: false });
    const short = versions.find((v) => v.short);
    expect(short).toBeDefined();
    expect(short!.metrics.cuts.short).toBeGreaterThan(0);
    // The same elements are cut in both, so they count the same in each.
    const usual = versions.find((v) => !v.short)!;
    expect(usual.metrics.cuts.short).toBe(0);
    expect(usual.metrics.cuts.whole).toBeGreaterThan(0);
  });
});
