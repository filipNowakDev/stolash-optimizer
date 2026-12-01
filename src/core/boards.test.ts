import { describe, expect, it } from 'vitest';
import { boardStats, layoutBoards, layoutChoices, type Board } from './boards';
import { FACTORY_SETTINGS } from './settings';
import type { Strip, StripFlag } from './types';

// Without the board trim, which boardTrim.test.ts covers.
const settings = { ...FACTORY_SETTINGS, trimBoardEdge: false };

function strip(
  stripWidth: number,
  orderLength = 2760,
  material = 'Dąb',
  flags: StripFlag[] = [],
  crossCut = false,
): Strip {
  return {
    groupKey: `${material}-${stripWidth}`,
    material,
    thickness: 18,
    edgeL1: null,
    edgeL2: undefined,
    stripWidth,
    crossCut,
    orderLength,
    pieces: [],
    usedLength: orderLength,
    offcut: 0,
    flags,
  };
}

/** Every strip placed once, unrotated, inside its board, a kerf apart from the others. */
function expectValid(boards: Board[], strips: Strip[]) {
  const placed = boards.flatMap((b) => b.blanks.flatMap((blank) => blank.strips));
  expect(placed.sort((a, b) => a - b)).toEqual(strips.map((_, i) => i));
  const gap = settings.sawKerf - 1e-6;
  for (const { blanks } of boards) {
    blanks.forEach((a, i) => {
      const first = strips[a.strips[0]!]!;
      expect(a.turned).toBe(first.crossCut);
      expect([a.dx, a.dy]).toEqual(a.turned ? [a.width, a.length] : [a.length, a.width]);
      expect(a.x + a.dx).toBeLessThanOrEqual(settings.maxLength + 1e-6);
      expect(a.y + a.dy).toBeLessThanOrEqual(settings.maxWidth + 1e-6);
      for (const b of blanks.slice(i + 1)) {
        const apart =
          a.x + a.dx + gap <= b.x ||
          b.x + b.dx + gap <= a.x ||
          a.y + a.dy + gap <= b.y ||
          b.y + b.dy + gap <= a.y;
        expect(apart).toBe(true);
      }
    });
  }
}

describe('layoutBoards', () => {
  it('rips strips side by side, with the cuts it needs', () => {
    // 3 × 600 + 2 × 3.2 = 1806.4 fits 2030; a fourth does not.
    const strips = Array.from({ length: 4 }, () => strip(600));
    const boards = layoutBoards(strips, settings);
    expect(boards.map((b) => b.blanks.length)).toEqual([3, 1]);
    // One full-length rip under each strip, none of them needing a crosscut.
    expect(boards.map((b) => [b.cuts, b.cutLength])).toEqual([
      [3, 8280],
      [1, 2760],
    ]);
    expectValid(boards, strips);
  });

  it('fills the space beside a short wide strip with narrower ones', () => {
    // As lanes these need 1024 + 600 + 3 × 300 = 2524 of width: two boards.
    const strips = [strip(1024, 600), strip(600), strip(300, 624), strip(300, 624), strip(300, 624)];
    const boards = layoutBoards(strips, settings);
    expect(boards).toHaveLength(1);
    expectValid(boards, strips);
  });

  it('mixes along- and across-grain strips on one board without rotating them', () => {
    const strips = [strip(600, 2030, 'Dąb', [], true), strip(600, 2000), strip(600, 2000)];
    const boards = layoutBoards(strips, settings);
    expect(boards).toHaveLength(1);
    expectValid(boards, strips);
  });

  it('keeps materials on separate boards', () => {
    const boards = layoutBoards([strip(300), strip(300, 2760, 'Buk')], settings);
    expect(boards.map((b) => b.material)).toEqual(['Dąb', 'Buk']);
  });

  it('keeps a doubled pair in one blank', () => {
    const strips = [strip(50, 2760, 'Dąb', ['doubled']), strip(50, 2760, 'Dąb', ['doubled'])];
    const [board] = layoutBoards(strips, settings);
    expect(board!.blanks).toMatchObject([{ strips: [0, 1], width: 103.2 }]);
  });

  it('stays valid, deterministic and close to the area bound on a mixed job', () => {
    const strips = Array.from({ length: 40 }, (_, i) =>
      strip(50 + ((i * 137) % 900), 300 + ((i * 331) % 2460), 'Dąb', [], i % 5 === 0 && i % 2 === 0),
    ).map((s) => (s.crossCut ? { ...s, orderLength: Math.min(s.orderLength, 2030) } : s));
    const boards = layoutBoards(strips, settings);
    expectValid(boards, strips);
    expect(layoutBoards(strips, settings)).toEqual(boards);
    const area = strips.reduce((sum, s) => sum + s.stripWidth * s.orderLength, 0);
    const bound = Math.ceil(area / (settings.maxLength * settings.maxWidth));
    expect(boards.length).toBeLessThanOrEqual(Math.ceil(bound * 1.3));
  });
});

describe('boardStats', () => {
  it('counts the shop cuts, waste and leftovers', () => {
    const strips = [{ ...strip(1000), pieces: [{ name: 'a', length: 1380, width: 1000 }] }];
    const [board] = layoutBoards(strips, settings);
    expect([board!.cuts, board!.cutLength]).toEqual([1, 2760]);
    const stats = boardStats(board!, strips, settings);
    expect([stats.own, stats.ownLength]).toEqual([1, 1000]);
    expect(stats.wastePercent).toBeCloseTo(100 - (1380 * 1000 * 100) / (2760 * 2030));
    expect(stats.offcuts).toEqual([
      { x: 0, y: 1003.2, dx: 2760, dy: 1026.8 },
      { x: 1383.2, y: 0, dx: 1376.8, dy: 1000 },
    ]);
  });
});

describe('elements delivered cut to size', () => {
  const part = (length: number, width: number, quantity: number, material = 'Oak') => ({
    name: 'Door',
    material,
    thickness: 18,
    length,
    width,
    quantity,
    edges: { left: { label: null, thickness: null } },
  });
  const sheet = { ...FACTORY_SETTINGS, maxLength: 2800, maxWidth: 2070 };
  const placed = (boards: ReturnType<typeof layoutBoards>) =>
    boards.flatMap((b) => b.blanks.filter((k) => k.whole));

  it('takes its place on a board, every one of them', () => {
    const boards = layoutBoards([], sheet, 0, [{ part: part(716, 596, 6), mayTurn: false }]);
    expect(placed(boards)).toHaveLength(6);
    expect(boards).toHaveLength(1);
    expect(boardStats(boards[0]!, [], sheet).own).toBe(0);
  });

  it('keeps to its material and thickness', () => {
    const boards = layoutBoards([], sheet, 0, [
      { part: part(700, 500, 1), mayTurn: false },
      { part: part(700, 500, 1, 'White'), mayTurn: false },
    ]);
    expect(boards.map((b) => b.material).sort()).toEqual(['Oak', 'White']);
  });

  it('is turned only without grain, and left off when no board takes it', () => {
    const long = part(2000, 2400, 1);
    expect(placed(layoutBoards([], sheet, 0, [{ part: long, mayTurn: false }]))).toEqual([]);
    expect(placed(layoutBoards([], sheet, 0, [{ part: long, mayTurn: true }]))[0]!.turned).toBe(true);
    const huge = part(3000, 500, 1);
    expect(layoutBoards([], sheet, 0, [{ part: huge, mayTurn: true }])).toEqual([]);
  });
});

describe('whole elements without grain', () => {
  const settings = { ...FACTORY_SETTINGS, maxLength: 2800, maxWidth: 2070, sawKerf: 4 };
  const part = (length: number, width: number, quantity: number) => ({
    name: 'p', material: 'm', thickness: 18, length, width, quantity, edges: {},
  });
  // A long door leaves a low strip under it, where a drawer front fits only lying down.
  const wholes = (mayTurn: boolean) => [
    { part: part(2700, 1750, 1), mayTurn },
    { part: part(210, 736, 2), mayTurn },
  ];

  it('are turned to save a board', () => {
    expect(layoutChoices([], settings, 0, wholes(false))[0]).toHaveLength(2);
    expect(layoutChoices([], settings, 0, wholes(true))[0]).toHaveLength(1);
  });
});
