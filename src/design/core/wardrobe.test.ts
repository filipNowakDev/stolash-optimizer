import { describe, expect, it } from 'vitest';
import { buildCustom, overlaps } from './custom';
import { newWardrobe } from './wardrobe';

const wardrobe = newWardrobe('w', { divider: 'Divider', plinth: 'Plinth' });

describe('the wardrobe preset', () => {
  it.each([
    {},
    { W: 900, H: 2000, D: 450 },
    { W: 1800, H: 2500, T: 16, Tb: 5 },
  ])('builds without clashes at %o', (change) => {
    const built = buildCustom({ ...wardrobe.params, ...change }, wardrobe.boards);
    expect(built.errors).toEqual([]);
    expect(built.boards).toHaveLength(wardrobe.boards.length);
    expect(overlaps(built.boards).map(([a, b]) => `${a.id}/${b.id}`)).toEqual([]);
  });

  it('has sides of the full height and two doors that meet in the middle', () => {
    const boards = new Map(
      buildCustom(wardrobe.params, wardrobe.boards).boards.map((b) => [b.id, b]),
    );
    expect(boards.get('side-left')!.size).toEqual({ x: 18, y: 2200, z: 597 });
    expect(boards.get('door-1')!.size).toEqual({ x: 596.5, y: 2118, z: 18 });
  });
});
