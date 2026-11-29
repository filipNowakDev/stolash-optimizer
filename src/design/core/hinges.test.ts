import { describe, expect, it } from 'vitest';
import type { Board } from './cabinet';
import { beyondChart, doorWeight, hingeCount } from './hinges';

const door = (width: number, height: number, thickness: number, extra: Partial<Board> = {}) =>
  ({ size: { x: width, y: height, z: thickness }, ...extra }) as Board;

describe('hinges to a door', () => {
  it('follow the height as the chart steps', () => {
    expect([750, 751, 1500, 1501, 2100, 2101, 2500].map((h) => hingeCount(h))).toEqual([2, 3, 3, 4, 4, 5, 5]);
  });

  it('follow the weight where that asks for more', () => {
    expect(hingeCount(700, 5.9)).toBe(2);
    expect(hingeCount(700, 8)).toBe(3);
    expect(hingeCount(1400, 15)).toBe(4);
    expect(hingeCount(2098, 15.3)).toBe(4);
  });

  it('go by weight on a door narrower than the chart is drawn for, one fewer at most', () => {
    // 300 × 2098 weighs about 7.7 kg: three by weight, four by height.
    expect(hingeCount(2098, 7.7, 300)).toBe(3);
    // Light enough for two by weight, but too tall to drop two.
    expect(hingeCount(2098, 5, 200)).toBe(3);
    expect(hingeCount(700, 3, 300)).toBe(2);
    // As wide as the chart: the greater of the two.
    expect(hingeCount(2098, 15, 600)).toBe(4);
    // A door of a 600 cabinet is a full-width one.
    expect(hingeCount(2118, 15, 596.5)).toBe(5);
  });

  it('estimate the weight by size, board and a glued panel', () => {
    expect(doorWeight(door(600, 2000, 18))).toBeCloseTo(14.7, 1);
    expect(doorWeight(door(600, 2000, 19, { boardKind: 'blockboardVeneer' }))).toBeCloseTo(11.4, 1);
    const milled = { applied: true, panel: 8 } as Board['milled'];
    expect(doorWeight(door(600, 2000, 18, { boardKind: 'mdf', milled }))).toBeCloseTo(23.7, 1);
  });

  it('say when a door is past what the chart covers', () => {
    expect(beyondChart(2500, 22)).toBe(false);
    expect(beyondChart(2600, 10)).toBe(true);
    expect(beyondChart(2000, 23)).toBe(true);
  });
});
