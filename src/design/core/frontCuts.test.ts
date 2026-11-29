import { describe, expect, it } from 'vitest';
import { planCuts, type Cut } from './frontCuts';

const cut = (length: number, label = String(length), item: Cut['item'] = 'frontPiece'): Cut => ({
  item,
  length,
  label,
});

describe('cutting inner fronts from stock', () => {
  it('puts short ones together, leaving room for the saw', () => {
    const [plan] = planCuts([cut(274), cut(527), cut(274), cut(738), cut(274)]);
    // 738 + 274 = 1012 and a kerf; 527 + 274 + 274 = 1075 does not fit.
    expect(plan!.bars.map((bar) => bar.cuts.map((c) => c.length))).toEqual([[738, 274], [527, 274], [274]]);
    expect(plan!.bars[0]!.left).toBe(1042 - 738 - 274 - 3);
  });

  it('does not fill a length to the last millimetre the saw would take', () => {
    expect(planCuts([cut(521), cut(521)])[0]!.bars).toHaveLength(2);
    expect(planCuts([cut(521), cut(518)])[0]!.bars).toHaveLength(1);
  });

  it('keeps each article apart and names what is too long', () => {
    const plans = planCuts([cut(300), cut(300, 'rail', 'gallery'), cut(1100)]);
    expect(plans.map((p) => [p.item, p.bars.length, p.tooLong.length])).toEqual([
      ['frontPiece', 1, 1],
      ['gallery', 1, 0],
    ]);
  });
});
