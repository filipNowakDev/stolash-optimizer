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
const inner = (type: string, count = 3) =>
  addDrawers(params, open.boards, field, count, id, type, true);

describe('internal drawers', () => {
  // Nothing of theirs laps over the boards round the compartment, as fronts do.
  it.each(['board', 'merivobox-M'])('share the space inside equally, %s', (type) => {
    const boards = buildCustom(params, inner(type)).boards;
    const bases = boards
      .filter((b) => b.role === 'drawerBottom')
      .map((b) => b.position.y)
      .sort((a, b) => a - b);
    expect(bases[1]! - bases[0]!).toBeCloseTo(bases[2]! - bases[1]!, 6);
    const { height, drawers } = drawerLayout(params, inner(type), field);
    expect(height).toBe(field.top.at - field.bottom.at);
    expect(Math.max(...drawers.map((d) => d.height)) - Math.min(...drawers.map((d) => d.height)))
      .toBeLessThanOrEqual(1);
    // Under the top one is the cabinet; the two below it have the same room.
    const [, middle, lowest] = drawerRooms(boards);
    expect(lowest!.clear!).toBeCloseTo(middle!.clear!, 6);
    expect(lowest!.sides).toBe(middle!.sides);
  });
});
