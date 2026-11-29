import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import {
  addShelves,
  compartmentAt,
  compartments,
  deleteBoard,
  doorsOn,
  moves,
  resize,
  split,
  type Compartment,
} from './compartments';
import { addDoorsOver } from './openings';
import { buildCustom, overlaps, type CustomBoard, type CustomParams } from './custom';

const open = newOpenCabinet('o');
const { params } = open;

/** Doors over one whole compartment. */
const addDoors = (
  at: CustomParams,
  boards: CustomBoard[],
  one: Compartment,
  count: 1 | 2,
  newId: () => string,
) =>
  addDoorsOver(at, boards, [{ field: one, bottom: one.bottom.at, top: one.top.at }], count, newId);

let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[], at: CustomParams = params) => {
  const result = buildCustom(at, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const field = (boards: CustomBoard[], x: number, y: number): Compartment =>
  compartmentAt(params, built(boards), x, y)!;
const size = (f: Compartment) => [f.right.at - f.left.at, f.top.at - f.bottom.at];
const find = (boards: CustomBoard[], key: string, at: CustomParams = params) =>
  built(boards, at).find((b) => b.id === key)!;
const clashes = (boards: CustomBoard[]) =>
  overlaps(built(boards))
    .filter(([a, b]) => a.role !== 'back' && b.role !== 'back')
    .map(([a, b]) => `${a.id}/${b.id}`);

/** The open cabinet with an upright in the middle and a shelf in the left half. */
const divided = () => {
  let boards = split(params, open.boards, field(open.boards, 300, 300), 'x', 305, 20, 'mid');
  boards = split(params, boards, field(boards, 100, 300), 'y', 200, 20, 'shelf');
  return boards;
};

describe('compartments', () => {
  it('is one inside an open cabinet', () => {
    const all = compartments(params, built(open.boards));
    expect(all.map(size)).toEqual([[564, 684]]);
    expect(compartmentAt(params, built(open.boards), 5, 300)).toBeNull();
  });

  it('splits, snapping to the middle', () => {
    const boards = divided();
    expect(find(boards, 'mid').position.x).toBe(291);
    expect(find(boards, 'mid').size.y).toBe(684);
    expect(find(boards, 'shelf').size.x).toBe(273);
    expect(compartments(params, built(boards))).toHaveLength(3);
    expect(clashes(boards)).toEqual([]);
  });

  it('keeps proportions when the box grows', () => {
    const wide = { ...params, W: 900 };
    const boards = divided();
    expect(find(boards, 'mid', wide).position.x).toBe(441);
    expect(find(boards, 'shelf', wide).size.x).toBe(423);
  });

  it('spaces removable shelves evenly without dividing anything', () => {
    const boards = addShelves(params, open.boards, field(open.boards, 300, 300), 2, id);
    expect(compartments(params, built(boards))).toHaveLength(1);
    const shelves = built(boards).filter((b) => b.removable);
    expect(shelves.map((s) => [s.position.x, s.size.x])).toEqual([
      [19, 562],
      [19, 562],
    ]);
    expect(shelves[1]!.position.y - (shelves[0]!.position.y + 18)).toBeCloseTo(216, 6);
  });

  it('leaves a removable shelf on each side of a new upright', () => {
    const shelved = addShelves(params, open.boards, field(open.boards, 300, 300), 1, id);
    const boards = split(params, shelved, field(shelved, 300, 100), 'x', 300, 20, 'mid');
    const shelves = built(boards).filter((b) => b.removable);
    expect(shelves.map((s) => s.size.x)).toEqual([271, 271]);
    expect(clashes(boards)).toEqual([]);
  });

  it('covers the outer board whole and shares the one in the middle', () => {
    const boards = addDoors(params, divided(), field(divided(), 400, 300), 1, () => 'door');
    const door = find(boards, 'door');
    expect([door.position.x, door.position.x + door.size.x]).toEqual([301.5, 598]);
    expect([door.position.y, door.size.y]).toEqual([2, 716]);
    expect(doorsOn(built(boards), field(boards, 400, 300))).toEqual(['door']);
    // The neighbour is not counted as having it.
    expect(doorsOn(built(boards), field(boards, 100, 100))).toEqual([]);
    expect(clashes(boards)).toEqual([]);
  });

  it('puts two doors that meet in the middle, replacing what was there', () => {
    const one = addDoors(params, open.boards, field(open.boards, 300, 300), 1, id);
    const two = addDoors(params, one, field(one, 300, 300), 2, id);
    const doors = built(two).filter((b) => b.role === 'door');
    expect(doors.map((d) => [d.position.x, d.size.x])).toEqual([
      [2, 296.5],
      [301.5, 296.5],
    ]);
  });

  it('lets shelves reach on when an upright is deleted', () => {
    const boards = deleteBoard(params, divided(), 'mid');
    expect(find(boards, 'shelf').size.x).toBe(564);
    expect(clashes(boards)).toEqual([]);
  });

  it('does not run two level shelves into each other', () => {
    let boards = split(params, divided(), field(divided(), 400, 300), 'y', 200, 20, 'other');
    boards = deleteBoard(params, boards, 'mid');
    expect(clashes(boards)).toEqual([]);
  });
});

describe('an exact compartment size', () => {
  const width = (f: Compartment) => f.right.at - f.left.at;
  const sized = (boards: CustomBoard[], x: number, y: number, axis: 'x' | 'y', size: number) =>
    resize(params, boards, field(boards, x, y), axis, size)!;

  it('moves the shared divider, from either side of it', () => {
    const boards = divided();
    const left = sized(boards, 100, 100, 'x', 200);
    expect(left.params).toBe(params);
    expect(width(field(left.boards, 100, 100))).toBe(200);
    expect(width(field(left.boards, 400, 300))).toBe(564 - 200 - 18);
    // The right compartment has the divider on its left.
    expect(moves(built(boards), field(boards, 400, 300), 'x')).toBe('left');
    const right = sized(boards, 400, 300, 'x', 400);
    expect(width(field(right.boards, 400, 300))).toBe(400);
    expect(clashes(right.boards)).toEqual([]);
  });

  it('holds the size when the box grows', () => {
    const { boards } = sized(divided(), 100, 100, 'x', 200);
    const wide = { ...params, W: 900 };
    expect(width(compartmentAt(wide, built(boards, wide), 100, 100)!)).toBe(200);
  });

  it('moves a shelf for the height', () => {
    const { boards } = sized(divided(), 100, 100, 'y', 400);
    const lower = field(boards, 100, 100);
    expect(lower.top.at - lower.bottom.at).toBe(400);
  });

  it('changes the box where there is nothing to move', () => {
    const whole = field(open.boards, 300, 300);
    expect(moves(built(open.boards), whole, 'x')).toBe('box');
    expect(resize(params, open.boards, whole, 'x', 764)!.params.W).toBe(800);
    expect(resize(params, open.boards, whole, 'y', 700)!.params.H).toBe(736);
  });

  it('refuses a size that leaves no room next door', () => {
    const boards = divided();
    expect(resize(params, boards, field(boards, 100, 100), 'x', 600)).toBeNull();
    expect(resize(params, boards, field(boards, 100, 100), 'x', 0)).toBeNull();
  });
});

