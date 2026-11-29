import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import {
  compartmentAt,
  compartments,
  deleteBoard,
  resize,
  setShelves,
  split,
} from './compartments';
import { buildCustom, type CustomBoard, type CustomParams } from './custom';
import { addDrawers, drawerLayout } from './drawers';
import { setGaps } from './gaps';
import { moveBoard } from './move';

const open = newOpenCabinet('o');
const { params } = open;
const tall = { ...params, H: 1200 };
let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[], at: CustomParams = params) => {
  const result = buildCustom(at, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const at = (boards: CustomBoard[], y: number, size: CustomParams = params) =>
  compartmentAt(size, built(boards, size), 300, y)!;
/** The clear heights from the bottom up, shelves of either kind counted. */
const heights = (boards: CustomBoard[], size: CustomParams = params) => {
  const shelves = built(boards, size)
    .filter((b) => ['shelf', 'bottom', 'top'].includes(b.role) && !b.drawer)
    .sort((a, b) => a.position.y - b.position.y);
  return shelves
    .slice(1)
    .map((b, i) => Math.round((b.position.y - shelves[i]!.position.y - shelves[i]!.size.y) * 10) / 10);
};
const splitAt = (boards: CustomBoard[], y: number, point = y, name = id()) =>
  split(params, boards, at(boards, y), 'y', point, 5, name);

describe('fixed shelves', () => {
  it('share the space equally however often it is split, and when it grows', () => {
    const two = splitAt(open.boards, 360);
    const three = splitAt(two, 500, (at(two, 500).bottom.at + at(two, 500).top.at) / 2);
    expect(heights(three)).toEqual([216, 216, 216]);
    expect(heights(three, tall)).toEqual([376, 376, 376]);
  });

  it('hold a typed height, the others sharing the rest', () => {
    const two = splitAt(open.boards, 360);
    const three = splitAt(two, 500, (at(two, 500).bottom.at + at(two, 500).top.at) / 2);
    const typed = resize(params, three, at(three, 100), 'y', 300)!.boards;
    expect(heights(typed)).toEqual([300, 174, 174]);
    expect(heights(typed, tall)).toEqual([300, 414, 414]);
    // The top one too: the one under it gives way.
    const both = resize(params, typed, at(typed, 650), 'y', 100)!.boards;
    expect(heights(both, tall)).toEqual([300, 728, 100]);
  });

  it('hold the space under one dropped or dragged off the middle', () => {
    const low = splitAt(open.boards, 360, 200, 's');
    expect(heights(low, tall)[0]).toBe(173);
    const dragged = moveBoard(params, splitAt(open.boards, 360, 360, 's'), 's', 'y', -100, 0);
    expect(heights(dragged)).toEqual([233, 433]);
    expect(heights(dragged, tall)).toEqual([233, 913]);
  });

  it('give the spaces round a deleted shelf to one another', () => {
    const two = splitAt(open.boards, 360, 360, 'first');
    const three = splitAt(two, 500, (at(two, 500).bottom.at + at(two, 500).top.at) / 2);
    const left = deleteBoard(params, three, 'first');
    expect(heights(left)).toHaveLength(2);
    expect(compartments(params, built(left))).toHaveLength(2);
    expect(heights(left, tall)[0]).toBe(heights(left, tall)[1]);
  });
});

describe('removable shelves', () => {
  const shelves = () => setShelves(params, open.boards, at(open.boards, 360), 3, id);

  it('stay evenly spaced as the box grows', () => {
    expect(new Set(heights(shelves(), tall)).size).toBe(1);
  });

  it('keep the space set by dragging', () => {
    const boards = shelves();
    const [first] = built(boards).filter((b) => b.removable);
    const dragged = moveBoard(params, boards, first!.id, 'y', 50, 0);
    const [under, ...rest] = heights(dragged, tall);
    expect(under).toBe(heights(dragged)[0]);
    expect(new Set(rest).size).toBe(1);
  });
});

describe('drawers', () => {
  const field = at(open.boards, 360);
  const three = () => addDrawers(params, open.boards, field, 3, id);
  const fronts = (boards: CustomBoard[], size: CustomParams) =>
    built(boards, size)
      .filter((b) => b.role === 'drawerFront')
      .sort((a, b) => a.position.y - b.position.y)
      .map((b) => b.size.y);

  it('stay equal, or keep their typed heights, as the box grows', () => {
    expect(new Set(fronts(three(), tall)).size).toBe(1);
    const typed = addDrawers(params, three(), field, 3, id, 'board', false, 'rail', [
      { height: null, type: 'board' },
      { height: null, type: 'board' },
      { height: 140, type: 'board' },
    ]);
    expect(fronts(typed, params)).toEqual([285, 285, 140]);
    expect(fronts(typed, tall)).toEqual([525, 525, 140]);
    expect(drawerLayout(params, typed, field).drawers.map((d) => d.held)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('keep typed heights when the gap between fronts changes', () => {
    const typed = addDrawers(params, three(), field, 2, id, 'board', false, 'rail', [
      { height: null, type: 'board' },
      { height: 200, type: 'board' },
    ]);
    const changed = setGaps(params, typed, 'doorGap', 7);
    expect(fronts(changed.boards, changed.params)).toEqual([509, 200]);
  });
});
