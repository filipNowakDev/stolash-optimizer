import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { hingeOf } from './cabinet';
import { compartmentAt, compartments, deleteBoard, split } from './compartments';
import { buildCustom, overlaps, type CustomBoard } from './custom';
import { addDrawers } from './drawers';
import { addDoorsOver, doorsOverInner, slotAt, type Slot } from './openings';

const open = newOpenCabinet('o');
const { params } = open;

let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[]) => {
  const result = buildCustom(params, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const field = (boards: CustomBoard[], y = 300) => compartmentAt(params, built(boards), 300, y)!;
const slot = (boards: CustomBoard[], y: number): Slot => slotAt(params, built(boards), 300, y)!;
const of = (boards: CustomBoard[], role: string) => built(boards).filter((b) => b.role === role);
const span = (b: { position: { y: number }; size: { y: number } }) => [
  b.position.y,
  b.position.y + b.size.y,
];
const clashes = (boards: CustomBoard[]) =>
  overlaps(built(boards))
    .filter(([a, b]) => a.role !== 'back' && b.role !== 'back')
    .map(([a, b]) => `${a.role}/${b.role}`);

describe('doors over several compartments', () => {
  // Two fixed shelves make three compartments.
  const once = split(params, open.boards, field(open.boards), 'y', 240, 0, 's1');
  const shelved = split(params, once, field(once, 500), 'y', 480, 0, 's2');

  it('covers the picked ones and leaves the rest open', () => {
    expect(compartments(params, built(shelved))).toHaveLength(3);
    const boards = addDoorsOver(params, shelved, [slot(shelved, 100), slot(shelved, 350)], 1, id);
    const [door] = of(boards, 'door');
    const shelves = of(boards, 'shelf').map((s) => s.position.y).sort((a, b) => a - b);
    // From under the bottom board to half way over the upper shelf.
    expect(door!.position.y).toBe(2);
    expect(span(door!)[1]).toBeCloseTo(shelves[1]! + 9 - 1.5, 6);
    expect(clashes(boards)).toEqual([]);
  });

  it('hangs two doors on opposite sides', () => {
    const boards = addDoorsOver(params, shelved, [slot(shelved, 100)], 2, id);
    expect(of(boards, 'door').map((d) => hingeOf(d, params.W))).toEqual(['left', 'right']);
  });
});

describe('doors over drawers', () => {
  const drawers = addDrawers(params, open.boards, field(open.boards), 3, id);

  it('picks one drawer by its front', () => {
    expect(slot(drawers, 100).drawer).toBeDefined();
    expect(slot(drawers, 100).drawer).not.toBe(slot(drawers, 600).drawer);
  });

  it('makes all of them inner drawers', () => {
    const boards = addDoorsOver(
      params,
      drawers,
      [slot(drawers, 100), slot(drawers, 350), slot(drawers, 600)],
      2,
      id,
    );
    expect(of(boards, 'drawerFront')).toEqual([]);
    expect(of(boards, 'drawerSide')).toHaveLength(6);
    expect(of(boards, 'drawerSide').every((b) => b.inner)).toBe(true);
    expect(of(boards, 'door').map(span)).toEqual([
      [2, 718],
      [2, 718],
    ]);
    expect(clashes(boards)).toEqual([]);
  });

  it('asks for zero protrusion hinges only on doors with drawers behind', () => {
    const boards = addDoorsOver(params, drawers, [slot(drawers, 100)], 2, id);
    expect(doorsOverInner(built(boards))).toHaveLength(2);
    expect(doorsOverInner(built(addDoorsOver(params, open.boards, [slot(open.boards, 300)], 2, id)))).toEqual([]);
  });

  it('can close in only the lower two', () => {
    const boards = addDoorsOver(
      params,
      drawers,
      [slot(drawers, 100), slot(drawers, 350)],
      1,
      id,
    );
    const [front] = of(boards, 'drawerFront');
    const [door] = of(boards, 'door');
    expect(of(boards, 'drawerFront')).toHaveLength(1);
    expect(front!.position.y - span(door!)[1]!).toBeCloseTo(3, 0);
    expect(clashes(boards)).toEqual([]);
  });

  it('keeps a door that is there when drawers go in behind it', () => {
    const door = addDoorsOver(params, open.boards, [slot(open.boards, 300)], 1, id);
    const boards = addDrawers(params, door, field(door), 2, id);
    expect(of(boards, 'door')).toHaveLength(1);
    expect(of(boards, 'drawerFront')).toEqual([]);
    expect(of(boards, 'drawerSide')).toHaveLength(4);
    expect(clashes(boards)).toEqual([]);
  });

  it('refuses MERIVOBOX N, which has no inner drawer', () => {
    const metal = addDrawers(params, open.boards, field(open.boards), 2, id, 'merivobox-N');
    expect(addDoorsOver(params, metal, [slot(metal, 100)], 1, id)).toBe(metal);
  });

  it('still deletes an inner drawer whole', () => {
    const boards = addDoorsOver(params, drawers, [slot(drawers, 100)], 1, id);
    const side = boards.find((b) => b.inner)!;
    expect(deleteBoard(params, boards, side.id)).toHaveLength(boards.length - 5);
  });
});
