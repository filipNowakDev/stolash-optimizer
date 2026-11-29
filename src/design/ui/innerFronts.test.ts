import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from '../core/box';
import { compartmentAt } from '../core/compartments';
import { buildCustom } from '../core/custom';
import { addDrawers } from '../core/drawers';
import { frontCuts, hardwareRows, withStock } from './hardware';

describe('inner drawer fronts to buy', () => {
  const open = newOpenCabinet('o');
  const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
  let n = 0;
  const filled = addDrawers(open.params, open.boards, field, 3, () => `n${++n}`, 'merivobox-M', true);
  const boards = buildCustom(open.params, filled).boards;

  it('are counted as lengths, two cuts of this cabinet to a length, with brackets to each', () => {
    const cuts = frontCuts('en', boards, 'Box');
    // Inside 564, less 126.
    expect(cuts.map((c) => c.length)).toEqual([438, 438, 438]);
    expect(cuts.map((c) => c.label).sort()).toEqual([
      'Box, drawer 1 from the top',
      'Box, drawer 2 from the top',
      'Box, drawer 3 from the top',
    ]);
    const { rows, plan } = withStock('en', hardwareRows('en', boards, 600, 'confirmat'), cuts);
    expect(plan[0]!.bars.map((bar) => bar.cuts.length)).toEqual([2, 1]);
    const quantity = (start: string) => rows.filter((r) => r.name.startsWith(start)).map((r) => [r.name, r.quantity]);
    expect(quantity('MERIVOBOX inner front piece')).toEqual([['MERIVOBOX inner front piece ZV4.1042M, 1042 mm', 2]]);
    expect(quantity('MERIVOBOX front bracket set')).toEqual([['MERIVOBOX front bracket set ZI4.0MS1', 3]]);
    expect(rows.some((r) => r.name.includes('cut to'))).toBe(false);
  });
});
