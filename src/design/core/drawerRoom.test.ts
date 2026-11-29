import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';
import { drawerRooms } from './drawerRoom';
import { addDrawers } from './drawers';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const field = compartmentAt(params, buildCustom(params, open.boards).boards, 300, 300)!;
const rooms = (type: string, internal = false) =>
  drawerRooms(
    buildCustom(params, addDrawers(params, open.boards, field, 3, id, type, internal)).boards,
  );

describe('room inside drawers', () => {
  it('measures a board box between its walls, from the top drawer down', () => {
    const found = rooms('board');
    expect(found).toHaveLength(3);
    for (const room of found) {
      // 564 inside the cabinet, less the runners and the drawer's own sides.
      expect(room.width).toBe(564 - 2 * 13 - 2 * 18);
      expect(room.depth).toBe(500 - 2 * 18);
      // Something taller than the sides still goes in, up to what is above.
      expect(room.clear!).toBeGreaterThan(room.sides);
    }
    // The top one has the cabinet top over it, the others the next drawer.
    const [top, middle] = found;
    expect(top!.sides).toBe(middle!.sides);
    expect(top!.clear).toBeLessThan(250);
  });

  it('lists them from the top', () => {
    const boards = buildCustom(params, addDrawers(params, open.boards, field, 3, id)).boards;
    const heights = drawerRooms(boards).map(
      (r) => boards.find((b) => b.drawer === r.drawer)!.position.y,
    );
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
  });

  it('measures bought drawers, outside and behind a door', () => {
    for (const internal of [false, true]) {
      const found = rooms('merivobox-M', internal);
      expect(found).toHaveLength(3);
      for (const room of found) {
        expect(room.width).toBeGreaterThan(450);
        expect(room.sides).toBeGreaterThan(50);
        expect(room.clear!).toBeGreaterThanOrEqual(room.sides);
      }
    }
  });

  it('has nothing to say without drawers', () => {
    expect(drawerRooms(buildCustom(params, open.boards).boards)).toEqual([]);
  });
});
