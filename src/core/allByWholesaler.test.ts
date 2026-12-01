// @vitest-environment node
// The version where the wholesaler makes every cut: no strips, every part laid straight on a
// board and delivered cut to size and banded, so nothing is left to cut in the shop.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calculateVersions } from './job';
import { decodeFile, parseRows, proposeMap, readTable, suggestGrainLock } from './parse';
import { FACTORY_SETTINGS } from './settings';
import type { Edge, Part, Settings } from './types';

// Lengths here are worked out by hand, without the board trim (tested in boardTrim.test.ts).
const settings: Settings = { ...FACTORY_SETTINGS, algorithm: 'optimized', trimBoardEdge: false };

const edges = (...sides: Edge[]) =>
  Object.fromEntries(sides.map((s) => [s, { label: null, thickness: null }]));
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
const run = (parts: Part[], grain: Record<string, boolean> = { Dąb: true }, over: Partial<Settings> = {}) =>
  calculateVersions(parts, { ...settings, ...over }, grain, {});
const everything = (versions: ReturnType<typeof run>) => versions.find((v) => v.allByWholesaler);

const parts: Part[] = [
  part({ name: 'Shelf', length: 800, width: 300, quantity: 4, edges: edges('right') }),
  part({ name: 'Side', length: 700, width: 400, quantity: 2, edges: edges('left', 'right', 'top') }),
  part({ name: 'Back', length: 600, width: 500, quantity: 3 }),
];

describe('all cuts by the wholesaler', () => {
  it('is offered last, so it is never the version that is chosen first', () => {
    const versions = run(parts);
    const last = versions[versions.length - 1]!;
    expect(last.id).toBe('wholesaler');
    expect(last.allByWholesaler).toBe(true);
    expect(last.number).toBe(versions.length);
    expect(versions.slice(0, -1).every((v) => !v.allByWholesaler)).toBe(true);
    expect(versions[0]!.allByWholesaler).toBe(false);
  });

  it('has no strips and nothing for the shop to cut', () => {
    const v = everything(run(parts))!;
    expect(v.strips).toEqual([]);
    expect(v.rows).toEqual([]);
    expect(v.metrics.ownLength).toBe(0);
    expect(v.metrics.boards).toBeGreaterThan(0);
  });

  it('puts every part on a board, once for each piece, and lists them all as cut to size', () => {
    const v = everything(run(parts))!;
    const placed = v.boards.flatMap((b) => b.blanks).filter((b) => b.whole);
    const wanted = parts.reduce((sum, p) => sum + p.quantity, 0);
    expect(placed).toHaveLength(wanted);
    expect(placed.map((b) => b.whole!.name).sort()).toEqual(
      parts.flatMap((p) => Array(p.quantity).fill(p.name)).sort(),
    );
    const listed = v.exceptions.filter((e) => e.reason === 'allByWholesaler' || e.reason === 'finishedPart');
    expect(listed.reduce((sum, e) => sum + e.part.quantity, 0)).toBe(wanted);
  });

  it('counts every cut as the wholesaler`s', () => {
    const v = everything(run(parts))!;
    expect(v.metrics.cutLength).toBeGreaterThan(0);
    expect(v.metrics.cuts).toEqual({ strips: 0, short: 0, whole: v.metrics.cutLength, trim: 0 });
    expect(v.metrics.cutLength).toBeCloseTo(
      v.boards.reduce((sum, b) => sum + b.cutLength, 0),
      6,
    );
  });

  it('bands each banded edge once, at the part`s own length', () => {
    const v = everything(run(parts))!;
    // Shelf: one edge along the length, 800 × 4. Side: two long edges and one short, ×2.
    const expected = 800 * 4 + (700 + 700 + 400) * 2;
    expect(v.metrics.banding).toBe(expected);
    expect(v.banding.reduce((sum, b) => sum + b.strips, 0)).toBe(0);
    // A strip is banded over its whole order length, so no other version bands less.
    for (const other of run(parts).filter((x) => !x.allByWholesaler))
      expect(other.metrics.banding).toBeGreaterThanOrEqual(expected);
  });

  it('is the same every time', () => {
    const a = everything(run(parts))!;
    const b = everything(run(parts))!;
    expect(b.metrics).toEqual(a.metrics);
    expect(b.boards.map((x) => x.blanks.length)).toEqual(a.boards.map((x) => x.blanks.length));
  });

  it('is not offered when no part would go on a strip, as it would be the same as the rest', () => {
    const onlyFinished = [part({ name: 'Door', length: 700, width: 400, edges: edges('left', 'right', 'top') })];
    const versions = run(onlyFinished);
    expect(versions.some((v) => v.allByWholesaler)).toBe(false);
  });

  it('keeps a part too big for a board on its list only, as every version does', () => {
    const big = [
      part({ name: 'Long', length: 3000, width: 200, edges: edges('right') }),
      part({ name: 'Small', length: 500, width: 200, edges: edges('right') }),
    ];
    const v = everything(run(big))!;
    expect(v.exceptions.find((e) => e.part.name === 'Long')?.reason).toBe('longerThanBoard');
    expect(v.boards.flatMap((b) => b.blanks).filter((b) => b.whole).map((b) => b.whole!.name)).toEqual(['Small']);
  });

  it('turns a part with no grain to keep, and not one whose grain is kept', () => {
    // 2000 long, 2500 wide fits the 2760 × 2030 board only turned.
    const wide = [part({ name: 'Wide', length: 2000, width: 2500, edges: edges('right') }), part({ name: 'X', edges: edges('right') })];
    const kept = everything(run(wide, { Dąb: true }))!;
    expect(kept.exceptions.find((e) => e.part.name === 'Wide')?.reason).toBe('widthExceedsBoard');
    const free = everything(run(wide, { Dąb: false }))!;
    expect(free.exceptions.find((e) => e.part.name === 'Wide')?.reason).toBe('allByWholesaler');
    expect(free.boards.flatMap((b) => b.blanks).some((b) => b.whole?.name === 'Wide' && b.turned)).toBe(true);
  });

  it('keeps materials and thicknesses on boards of their own', () => {
    const mixed = [
      part({ name: 'A', material: 'Dąb', edges: edges('right') }),
      part({ name: 'B', material: 'Buk', edges: edges('right') }),
      part({ name: 'C', material: 'Dąb', thickness: 36, edges: edges('right') }),
    ];
    const v = everything(run(mixed, { Dąb: true, Buk: true }))!;
    expect(v.boards).toHaveLength(3);
    for (const board of v.boards) {
      expect(new Set(board.blanks.map((b) => b.whole!.material)).size).toBe(1);
      expect(new Set(board.blanks.map((b) => b.whole!.thickness)).size).toBe(1);
    }
  });
});

describe('all cuts by the wholesaler, on the sample file', () => {
  const bytes = readFileSync(new URL('./testdata/lista-formatek.csv', import.meta.url));
  const table = readTable(decodeFile(new Uint8Array(bytes).buffer).text);
  const { parts: sample } = parseRows(table, proposeMap(table, null).map);
  const grain = Object.fromEntries(sample.map((p) => [p.material, suggestGrainLock(p.material)]));

  it('lays every piece of the 26 parts on boards, and leaves the shop nothing to cut', () => {
    const versions = calculateVersions(sample, { ...settings }, grain, {});
    const v = versions.find((x) => x.allByWholesaler)!;
    expect(v).toBeDefined();
    const wanted = sample.reduce((sum, p) => sum + p.quantity, 0);
    const placed = v.boards.flatMap((b) => b.blanks).filter((b) => b.whole).length;
    const uncovered = v.exceptions
      .filter((e) => e.reason !== 'allByWholesaler' && e.reason !== 'finishedPart' && e.reason !== 'adjacentEdges'
        && e.reason !== 'mixedEdgeProducts' && e.reason !== 'narrowEnds')
      .reduce((sum, e) => sum + e.part.quantity, 0);
    expect(placed + uncovered).toBe(wanted);
    expect(v.metrics.ownLength).toBe(0);
    expect(v.strips).toEqual([]);
  });
});
