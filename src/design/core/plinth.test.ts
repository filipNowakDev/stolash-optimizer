import { describe, expect, it } from 'vitest';
import { buildBox, newBox, type Box } from './box';
import { addBox, newComposition, resolve, type Composition } from './composition';
import { legsOf, setLegs } from './legs';
import { NO_PLINTH, plinthBoards, type PlinthSide } from './plinth';
import { newWardrobe } from './wardrobe';

const box = (params: Partial<{ W: number; H: number; D: number; legs: number }> = {}): Box => {
  const made = newBox('b');
  return { ...made, params: { ...made.params, legs: 100, ...params } };
};
const together = (...boxes: Box[]) =>
  boxes.reduce((c, b, i) => addBox(c, b, `b${i}`), newComposition('c'));
const plinth = (composition: Composition, sides: PlinthSide[]) => {
  const withIt = { ...composition, plinth: { ...NO_PLINTH, sides } };
  return plinthBoards(withIt, resolve(withIt)).map((b) => ({
    x: [b.position.x, b.position.x + b.size.x],
    y: b.size.y,
    z: [b.position.z, b.position.z + b.size.z],
  }));
};

describe('legs', () => {
  it('adds pairs as the box gets wider, below the box', () => {
    expect(legsOf({ W: 600, D: 560, legs: 0 })).toEqual([]);
    expect(legsOf({ W: 600, D: 560, legs: 100 })).toHaveLength(4);
    expect(legsOf({ W: 1200, D: 560, legs: 100 })).toHaveLength(6);
    expect(legsOf({ W: 600, D: 560, legs: 100 })[0]!.position.y).toBe(-100);
  });

  it('raises the box in a composition, and what is stacked on it', () => {
    const [low] = resolve(together(box()));
    expect([low!.size.y, low!.position.y]).toEqual([820, 0]);
    expect(Math.min(...low!.boards.filter((b) => b.role !== 'leg').map((b) => b.position.y))).toBe(100);
  });

  it('takes the place of the wardrobe plinth', () => {
    const wardrobe = newWardrobe('w', { divider: 'Divider', plinth: 'Plinth' });
    const raised = setLegs(wardrobe.params, wardrobe.boards, 100);
    const built = buildBox({ ...wardrobe, ...raised });
    expect(built.errors).toEqual([]);
    expect(built.boards!.some((b) => b.id === 'plinth')).toBe(false);
    expect(built.boards!.find((b) => b.id === 'bottom')!.position.y).toBe(0);
  });
});

describe('the plinth', () => {
  it('is nothing until sides are chosen, or without legs', () => {
    expect(plinth(together(box()), [])).toEqual([]);
    expect(plinth(together(box({ legs: 0 })), ['front'])).toEqual([]);
  });

  it('spans boxes standing together, set back from the front', () => {
    expect(plinth(together(box(), box({ W: 400 })), ['front'])).toEqual([
      { x: [0, 1000], y: 100, z: [492, 510] },
    ]);
  });

  it('turns the corners onto the chosen ends', () => {
    expect(plinth(together(box()), ['front', 'left'])).toEqual([
      { x: [50, 600], y: 100, z: [492, 510] },
      { x: [50, 68], y: 100, z: [0, 492] },
    ]);
    expect(plinth(together(box()), ['front', 'left', 'right', 'back'])).toHaveLength(4);
  });

  it('breaks where the depth steps', () => {
    expect(plinth(together(box(), box({ D: 400 })), ['front']).map((p) => [p.x, p.z])).toEqual([
      [[0, 600], [492, 510]],
      [[600, 1200], [332, 350]],
    ]);
  });

  it('is cut into pieces that fit a sheet', () => {
    const long = together(box({ W: 1500 }), box({ W: 1500 }));
    expect(plinth(long, ['front']).map((p) => p.x)).toEqual([
      [0, 1500],
      [1500, 3000],
    ]);
  });
});
