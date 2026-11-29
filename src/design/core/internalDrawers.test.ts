import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';
import { drawerRooms } from './drawerRoom';
import { addDrawers, drawerLayout } from './drawers';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const field = compartmentAt(params, buildCustom(params, open.boards).boards, 300, 300)!;
const inner = (type: string, count = type === 'merivobox-K' ? 2 : 3) =>
  addDrawers(params, open.boards, field, count, id, type, true);

describe('internal drawers', () => {
  // Nothing of theirs laps over the boards round the compartment, as fronts do.
  it.each(['board', 'merivobox-M', 'merivobox-K'])('get equal room inside, %s', (type) => {
    const boards = buildCustom(params, inner(type)).boards;
    const bases = boards
      .filter((b) => b.role === 'drawerBottom')
      .map((b) => b.position.y)
      .sort((a, b) => a - b);
    if (bases.length > 2) expect(bases[1]! - bases[0]!).toBeCloseTo(bases[2]! - bases[1]!, 6);
    const { drawers } = drawerLayout(params, inner(type), field);
    expect(Math.max(...drawers.map((d) => d.height)) - Math.min(...drawers.map((d) => d.height)))
      .toBeLessThanOrEqual(1);
    // The same room in each, the top one under the cabinet top included.
    const rooms = drawerRooms(boards);
    const [top, ...lower] = rooms.map((r) => r.clear!);
    expect(Math.max(...lower) - Math.min(...lower)).toBeLessThanOrEqual(1);
    // A bought drawer's front hangs 8 below its base, over the one underneath.
    const hanging = type === 'board' ? 0 : 8;
    expect(Math.abs(top! - hanging - lower[0]!)).toBeLessThanOrEqual(1);
    expect(new Set(rooms.map((r) => r.sides)).size).toBe(1);
  });
});
