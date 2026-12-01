import { describe, expect, it } from 'vitest';
import { layoutChoices } from './boards';
import { calculateVersions } from './job';
import { FACTORY_SETTINGS } from './settings';
import type { Edge, Part, Settings } from './types';

// A real job of 55 parts that fills 7 boards of 2760 × 2030 closely.
const JOB: [length: number, width: number, quantity: number, edges: Edge[]][] = [
  [1264, 600, 5, ['left']],
  [2380, 600, 2, ['left']],
  [2378, 478, 2, ['left', 'right', 'top', 'bottom']],
  [614, 300, 7, ['left']],
  [2380, 282, 2, ['left']],
  [2378, 336, 1, ['left', 'top', 'bottom']],
  [196, 540, 1, ['left']],
  [200, 540, 1, ['left']],
  [256, 540, 1, ['left']],
  [416, 600, 5, ['left']],
  [1712, 600, 2, ['left']],
  [650, 540, 1, ['left']],
  [450, 540, 1, ['left']],
  [416, 540, 1, ['left']],
  [1820, 650, 2, ['left']],
  [650, 650, 1, ['left']],
  [404, 650, 2, ['left']],
  [1820, 650, 2, ['left']],
  [404, 650, 2, ['left']],
  [650, 1090, 2, ['top']],
  [1024, 600, 2, ['left']],
  [1024, 590, 3, ['left']],
  [2378, 528, 2, ['left', 'right', 'top', 'bottom']],
  [2380, 600, 2, ['left']],
  [660, 650, 2, ['left']],
  [624, 650, 1, ['left']],
];

const parts: Part[] = JOB.map(([length, width, quantity, edges], i) => ({
  name: `p${i}`,
  material: 'M',
  thickness: 18,
  length,
  width,
  quantity,
  edges: Object.fromEntries(edges.map((e) => [e, { label: null, thickness: null }])),
}));
const settings: Settings = { ...FACTORY_SETTINGS, algorithm: 'optimized' };

describe('placing elements freely, with no strips', () => {
  for (const lock of [false, true]) {
    it(`needs no more boards than the strips do, grain lock ${lock ? 'on' : 'off'}`, () => {
      const versions = calculateVersions(parts, settings, { M: lock }, {});
      const all = versions.find((v) => v.allByWholesaler)!;
      expect(all.boards.length).toBe(7);
      expect(all.boards.length).toBeLessThanOrEqual(versions[0]!.boards.length);
      expect(all.boards.flatMap((b) => b.blanks)).toHaveLength(55);
      if (lock) expect(all.boards.flatMap((b) => b.blanks).some((b) => b.turned)).toBe(false);
    }, 30000);
  }

  it('turns elements with free grain to save boards', () => {
    // Three of these lie on one board only when one is turned.
    const wholes = (mayTurn: boolean) => [{ part: { ...parts[0]!, length: 1800, width: 900, quantity: 3 }, mayTurn }];
    expect(layoutChoices([], settings, undefined, wholes(true), true)[0]).toHaveLength(1);
    expect(layoutChoices([], settings, undefined, wholes(false), true)[0]).toHaveLength(2);
  });
});
