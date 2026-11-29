import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom, type CustomBoard } from './custom';
import { addDrawers, drawerLayout, type DrawerSize } from './drawers';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[]) => {
  const result = buildCustom(params, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const field = compartmentAt(params, built(open.boards), 300, 300)!;
const make = (internal = false, type = 'board') =>
  addDrawers(params, open.boards, field, 3, id, type, internal);
const resize = (boards: CustomBoard[], sizes: DrawerSize[], internal = false) =>
  addDrawers(params, boards, field, sizes.length, id, 'board', internal, 'rail', sizes);
const fronts = (boards: CustomBoard[]) =>
  built(boards)
    .filter((b) => b.role === 'drawerFront')
    .sort((a, b) => a.position.y - b.position.y)
    .map((b) => b.size.y);

describe('drawers of their own sizes', () => {
  it('reads back the drawers there are, outside or behind a door', () => {
    for (const internal of [false, true]) {
      const { height, drawers } = drawerLayout(params, make(internal), field);
      expect(drawers).toHaveLength(3);
      const each = (height - 2 * params.doorGap) / 3;
      for (const drawer of drawers) expect(Math.abs(drawer.height - each)).toBeLessThanOrEqual(1.5);
    }
  });

  it('gives each front its height and each box its own depth of side', () => {
    const boards = make();
    const { height } = drawerLayout(params, boards, field);
    const total = height - 2 * params.doorGap;
    const heights = [total - 300, 180, 120];
    const sized = resize(boards, heights.map((h) => ({ height: h, type: 'board' })));
    expect(fronts(sized)).toEqual(heights);
    expect(drawerLayout(params, sized, field).drawers.map((d) => d.height)).toEqual(heights);
    const walls = built(sized)
      .filter((b) => b.role === 'drawerSide')
      .map((b) => b.size.y);
    expect(new Set(walls).size).toBe(3);
  });

  it('mixes kinds', () => {
    const boards = make(false, 'merivobox-M');
    const { height } = drawerLayout(params, boards, field);
    const total = height - 2 * params.doorGap;
    const sized = resize(boards, [
      { height: total - 320, type: 'merivobox-E' },
      { height: 160, type: 'merivobox-M' },
      { height: 160, type: 'board' },
    ]);
    expect(drawerLayout(params, sized, field).drawers.map((d) => d.type)).toEqual([
      'merivobox-E',
      'merivobox-M',
      'board',
    ]);
  });

  it('refuses heights that do not add up, or too low for the drawer', () => {
    const boards = make();
    const same = (h: number[], type = 'board') =>
      resize(boards, h.map((height) => ({ height, type }))) === boards;
    expect(same([200, 200, 200])).toBe(true);
    const total = drawerLayout(params, boards, field).height - 2 * params.doorGap;
    expect(same([total - 40, 20, 20])).toBe(true);
    expect(same([total - 200, 100, 100], 'merivobox-E')).toBe(true);
  });
});
