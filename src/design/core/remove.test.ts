import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { addShelves, compartmentAt, compartments, split } from './compartments';
import { buildCustom, overlaps, type CustomBoard, type CustomParams } from './custom';
import { addDrawers } from './drawers';
import { cutOut, join, joinable } from './remove';

const open = newOpenCabinet('o');
const { params } = open;

let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[], at: CustomParams = params) => {
  const result = buildCustom(at, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const field = (boards: CustomBoard[], x: number, y: number) =>
  compartmentAt(params, built(boards), x, y)!;
const sizes = (boards: CustomBoard[], at: CustomParams = params) =>
  compartments(at, built(boards, at))
    .map((f) => [f.right.at - f.left.at, f.top.at - f.bottom.at])
    .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
const clashes = (boards: CustomBoard[], at: CustomParams = params) =>
  overlaps(built(boards, at)).filter(([a, b]) => a.role !== 'back' && b.role !== 'back').length;

/** Three columns, the middle one with drawers, the left one with a shelf. */
const columns = () => {
  let boards = split(params, open.boards, field(open.boards, 300, 300), 'x', 209, 0, 'a');
  boards = split(params, boards, field(boards, 500, 300), 'x', 400, 0, 'b');
  boards = addShelves(params, boards, field(boards, 100, 300), 1, id);
  return addDrawers(params, boards, field(boards, 300, 300), 2, id);
};

describe('deleting a compartment', () => {
  it('gives its space to a neighbour and takes its contents', () => {
    const boards = columns();
    const middle = field(boards, 300, 300);
    expect(joinable(params, boards, middle)).toEqual(['left', 'right']);
    const joined = join(params, boards, middle, 'right');
    expect(joined.some((b) => b.drawer)).toBe(false);
    expect(joined.filter((b) => b.removable)).toHaveLength(1);
    expect(sizes(joined)).toHaveLength(2);
    expect(clashes(joined)).toBe(0);
  });

  it('makes the box narrower, leaving the other columns as wide as they were', () => {
    const boards = columns();
    const before = sizes(boards);
    const middle = field(boards, 300, 300);
    const cut = cutOut(params, boards, middle, 'x')!;
    const gone = middle.right.at - middle.left.at;
    expect(cut.params.W).toBeCloseTo(600 - gone - 18, 6);
    const after = sizes(cut.boards, cut.params);
    expect(after).toHaveLength(2);
    for (const [width] of after) expect(before.some(([w]) => Math.abs(w! - width!) < 0.01)).toBe(true);
    expect(cut.boards.some((b) => b.drawer)).toBe(false);
    expect(cut.boards.filter((b) => b.removable)).toHaveLength(1);
    expect(clashes(cut.boards, cut.params)).toBe(0);
  });

  it('makes the box lower for a row', () => {
    const boards = split(params, open.boards, field(open.boards, 300, 300), 'y', 240, 0, 's');
    const cut = cutOut(params, boards, field(boards, 300, 100), 'y')!;
    expect(sizes(cut.boards, cut.params)).toEqual([[564, 720 - 240 - 9 - 18]]);
  });

  it('is not offered across a divider that others share', () => {
    let boards = split(params, open.boards, field(open.boards, 300, 300), 'x', 300, 0, 'a');
    boards = split(params, boards, field(boards, 100, 300), 'y', 360, 0, 's');
    // The divider runs past both left compartments.
    expect(joinable(params, boards, field(boards, 100, 100))).toEqual(['top']);
    expect(cutOut(params, boards, field(boards, 100, 100), 'x')).toBeNull();
    expect(cutOut(params, open.boards, field(open.boards, 300, 300), 'x')).toBeNull();
  });
});
