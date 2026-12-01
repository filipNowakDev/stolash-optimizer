import { describe, expect, it } from 'vitest';
import { cutBreakdown, layoutBoards } from './boards';
import { quantitiesOf } from './price';
import { calculate } from './job';
import { FACTORY_SETTINGS } from './settings';
import type { Part, Settings } from './types';

const trimmed: Settings = { ...FACTORY_SETTINGS, algorithm: 'optimized' };
const plain: Settings = { ...trimmed, trimBoardEdge: false };

// Six shelves 650 wide: two strips each hold four, so one board of two strips.
const parts: Part[] = [
  {
    name: 'p',
    material: 'M',
    thickness: 18,
    length: 650,
    width: 650,
    quantity: 6,
    edges: { left: { label: null, thickness: null } },
  },
];

describe('trimming one long edge of each board', () => {
  it('is on unless switched off', () => {
    expect(FACTORY_SETTINGS.trimBoardEdge).toBe(true);
  });

  it('adds one cut of the board`s length to every board', () => {
    const [with_] = calculate(parts, trimmed, {}, {}).boards;
    const [without] = calculate(parts, plain, {}, {}).boards;
    expect(with_!.trim).toBe(2760);
    expect(without!.trim).toBe(0);
    expect(with_!.cuts).toBe(without!.cuts + 1);
    expect(with_!.cutLength).toBeCloseTo(without!.cutLength + 2760);
  });

  it('is counted by itself, in the total and in the price', () => {
    const result = calculate(parts, trimmed, {}, {});
    const sources = cutBreakdown(result.boards, result.strips);
    expect(sources.trim).toBe(2760 * result.boards.length);
    expect(sources.strips + sources.short + sources.whole + sources.trim).toBeCloseTo(result.metrics.cutLength);
    expect(quantitiesOf(result, trimmed).cutting).toBeCloseTo(result.metrics.cutLength);
  });

  it('follows the size of the material`s boards, and adds nothing without boards', () => {
    const sized = { ...trimmed, boardSizes: { M: { length: 2800, width: 2070 } } };
    expect(calculate(parts, sized, {}, {}).boards[0]!.trim).toBe(2800);
    expect(layoutBoards([], trimmed)).toEqual([]);
  });
});
