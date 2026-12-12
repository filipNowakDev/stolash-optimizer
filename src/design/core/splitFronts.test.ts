import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { buildCustom } from './custom';
import type { Board } from './cabinet';
import { compartmentAt, split } from './compartments';
import { addDrawers } from './drawers';
import { addDoorsOver, slotAt } from './openings';
import { setSplit, splitAtBoard } from './splitBox';

const overlap = (a: Board, b: Board) =>
  (['x', 'y', 'z'] as const).every(
    (k) => Math.min(a.position[k] + a.size[k], b.position[k] + b.size[k]) - Math.max(a.position[k], b.position[k]) > 1e-6,
  );
const FRONTS = ['door', 'drawerFront'];

/** Drawers under, inner drawers behind a door over them, a fixed shelf between. */
const drawn = () => {
  const open = newOpenCabinet('o');
  const { params } = open;
  let boards = open.boards;
  let n = 0;
  const id = () => `n${++n}`;
  const build = () => buildCustom(params, boards).boards;
  boards = split(params, boards, compartmentAt(params, build(), 300, 300)!, 'y', 400, 0, 'mid');
  boards = addDrawers(params, boards, compartmentAt(params, build(), 300, 150)!, 3, id, 'board', false);
  boards = addDrawers(params, boards, compartmentAt(params, build(), 300, 600)!, 3, id, 'board', true);
  boards = addDoorsOver(params, boards, [slotAt(params, build(), 300, 600)!], 1, id);
  return { params, boards };
};

const placesOf = (list: Board[]) =>
  list
    .filter((b) => FRONTS.includes(b.role))
    .map((b) => [b.position.y, b.size.y, b.position.x, b.size.x].map((v) => Math.round(v * 1e6) / 1e6).join())
    .sort();

describe('drawers and doors over a board that becomes the joint', () => {
  it('stay exactly as they were, with the joint under the gap between them', () => {
    const { params, boards } = drawn();
    const before = buildCustom(params, boards).boards;
    const mid = before.find((b) => b.id === 'mid')!;
    expect(before.filter((b) => b.role === 'drawerFront')).toHaveLength(3);
    const made = splitAtBoard(params, boards, 'mid')!;
    expect(made).not.toBeNull();
    const built = buildCustom(made.params, made.boards).boards;
    expect(placesOf(built)).toEqual(placesOf(before));
    const fronts = built.filter((b) => FRONTS.includes(b.role));
    for (const [i, a] of fronts.entries())
      for (const b of fronts.slice(i + 1)) expect(overlap(a, b), `${a.id} ${b.id}`).toBe(false);
    // The gap between the fronts under and over is centred on the joint.
    const joint = mid.position.y + mid.size.y / 2;
    const under = Math.max(...fronts.filter((b) => b.position.y + b.size.y <= joint + 1).map((b) => b.position.y + b.size.y));
    const over = Math.min(...fronts.filter((b) => b.position.y >= joint - 1).map((b) => b.position.y));
    expect(joint - under).toBeCloseTo(over - joint);
    expect(built.find((b) => b.id === 'bottom-upper')!.position.y).toBeCloseTo(joint);
  });

  it('and are as they were when the split is removed, the shelf as it was', () => {
    const { params, boards } = drawn();
    const before = buildCustom(params, boards).boards;
    const made = splitAtBoard(params, boards, 'mid')!;
    const back = setSplit(made.params, made.boards, 0)!;
    const after = buildCustom(back.params, back.boards);
    expect(after.errors).toEqual([]);
    expect(placesOf(after.boards)).toEqual(placesOf(before));
    const geo = (list: Board[], id: string) => {
      const b = list.find((x) => x.id === id)!;
      return [b.position.y, b.size.y].map((v) => Math.round(v * 1e6) / 1e6);
    };
    expect(geo(after.boards, 'shelf-joint')).toEqual(geo(before, 'mid'));
    expect(after.boards.some((b) => /top-lower|bottom-upper|-upper/.test(b.id))).toBe(false);
  });
});
