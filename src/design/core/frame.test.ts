import { describe, expect, it } from 'vitest';
import { newBox } from './box';
import {
  addBox,
  boxOverlaps,
  detach,
  newComposition,
  placedBoards,
  resolve,
  setAngle,
  type Composition,
} from './composition';
import { extent } from './frame';
import { NO_PLINTH, plinthBoards } from './plinth';

const box = (legs = 0) => {
  const made = newBox('b');
  return { ...made, params: { ...made.params, legs } };
};
const two = (legs = 0) =>
  addBox(addBox(newComposition('c'), box(legs), 'a'), box(legs), 'b');
const sizes = (c: Composition) => resolve(c).map((r) => [r.size.x, r.size.z]);

describe('turning a box', () => {
  it('swaps width and depth at a quarter turn, keeping neighbours against it', () => {
    const turned = setAngle(two(), 'a', 90);
    expect(sizes(turned)).toEqual([
      [560, 600],
      [600, 560],
    ]);
    expect(resolve(turned)[1]!.position.x).toBe(560);
    expect(boxOverlaps(resolve(turned))).toEqual([]);
  });

  it('puts every board inside the room the box takes, front to the right', () => {
    const turned = setAngle(two(), 'a', 90);
    const boards = placedBoards(resolve(turned)).filter((b) => b.id.startsWith('a:'));
    for (const board of boards) {
      const { x, z } = extent(board);
      expect(x[0]).toBeGreaterThanOrEqual(-0.01);
      // Doors stand proud of the box's depth.
      expect(x[1]).toBeLessThanOrEqual(board.role === 'door' ? 578.01 : 560.01);
      expect(z[0]).toBeGreaterThanOrEqual(-0.01);
      expect(z[1]).toBeLessThanOrEqual(600.01);
    }
    const door = boards.find((b) => b.role === 'door')!;
    expect(extent(door).x).toEqual([560, 578]);
  });

  it('takes any angle, and wraps round', () => {
    expect(resolve(setAngle(two(), 'a', 45))[0]!.size.x).toBeCloseTo((600 + 560) / Math.SQRT2, 2);
    expect(setAngle(two(), 'a', -90).boxes[0]!.angle).toBe(270);
    expect(setAngle(two(), 'a', 360).boxes[0]!.angle).toBeUndefined();
  });

  it('sees past the corners of a box turned at an angle', () => {
    // The upright rectangles overlap here, the boxes do not.
    let c = setAngle(detach(two(), 'b', { x: 0, y: 0, z: 0 }), 'a', 45);
    c = detach(c, 'b', { x: 700, y: 0, z: 700 });
    expect(boxOverlaps(resolve(c))).toEqual([]);
    expect(boxOverlaps(resolve(detach(c, 'b', { x: 200, y: 0, z: 200 })))).toHaveLength(1);
  });

  it('turns the plinth with the box', () => {
    const c = {
      ...setAngle(addBox(newComposition('c'), box(100), 'a'), 'a', 90),
      plinth: { ...NO_PLINTH, sides: ['front' as const] },
    };
    const [plinth] = plinthBoards(c, resolve(c));
    // Facing right now, so set back from the right hand face.
    expect(extent(plinth!).x).toEqual([492, 510]);
    expect(extent(plinth!).z).toEqual([0, 600]);
  });
});
