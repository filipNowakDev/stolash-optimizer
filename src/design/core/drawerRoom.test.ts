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

  // Catalogue 2024/2025: the base 16 thick, 20 above the floor; the side or back
  // ending 20 plus the back's height above it (80.5, 103, 141, 204).
  it.each([
    ['N', 44.5],
    ['M', 67],
    ['K', 105],
    ['E', 67],
  ])('gives MERIVOBOX %s the catalogue sizes inside', (height, sides) => {
    const [room] = rooms(`merivobox-${height}`).slice(-1);
    // 564 inside the cabinet, less 28 each side; the base is NL - 26 long, NL 550 in this cabinet.
    expect([room!.width, room!.depth, room!.sides]).toEqual([508, 524, sides]);
  });

  it('closes the sides of high internal drawers with BOXCAP', () => {
    const made = (type: string, internal: boolean) =>
      buildCustom(params, addDrawers(params, open.boards, field, 2, id, type, internal)).boards;
    const caps = (type: string, internal: boolean) =>
      made(type, internal).filter((b) => b.item === 'boxcap');
    expect(caps('merivobox-E', true)).toHaveLength(4);
    expect(caps('merivobox-E', false)).toEqual([]);
    expect(caps('merivobox-M', true)).toEqual([]);
    const [cap] = caps('merivobox-E', true);
    // Set back from the door, 550 no longer fits in this depth.
    expect(cap!.size.z).toBe(500);
    // The side now reaches 204 above the floor of the space: 168 above the base.
    expect(drawerRooms(made('merivobox-E', true))[0]!.sides).toBe(168);
  });

  it('puts a bought drawer 20 above the floor of its space', () => {
    const boards = buildCustom(
      params,
      addDrawers(params, open.boards, field, 1, id, 'merivobox-M'),
    ).boards;
    const base = boards.find((b) => b.role === 'drawerBottom')!;
    expect(base.position.y - field.bottom.at).toBe(20);
    // Under the cabinet top: 684 clear, less the 36 the base takes.
    expect(drawerRooms(boards)[0]!.clear).toBe(648);
  });

  it('has nothing to say without drawers', () => {
    expect(drawerRooms(buildCustom(params, open.boards).boards)).toEqual([]);
  });
});
