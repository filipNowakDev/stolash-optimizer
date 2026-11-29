import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom, overlaps, type CustomBoard } from './custom';
import { addDrawers } from './drawers';
import { addDoorBesideFixed, type FixedFront } from './fixedFront';
import { setGaps } from './gaps';
import { addDoorsOver, slotAt } from './openings';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[], at = params) => {
  const result = buildCustom(at, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const slots = (boards: CustomBoard[]) => [slotAt(params, built(boards), 300, 300)!];
const make = (spec: Partial<FixedFront> = {}, boards = open.boards) =>
  addDoorBesideFixed(
    params,
    boards,
    slots(boards),
    { side: 'right', width: 250, hungOn: 'fixed', ...spec },
    id,
  );
const span = (boards: CustomBoard[], role: string, at = params) =>
  built(boards, at)
    .filter((b) => b.role === role)
    .map((b) => [b.position.x, b.position.x + b.size.x]);

describe('a door beside a fixed front', () => {
  it('closes the right part for good and opens the left, with nothing between', () => {
    const boards = make();
    expect(span(boards, 'blind')).toEqual([[348, 598]]);
    expect(span(boards, 'door')).toEqual([[2, 345]]);
    // No upright behind the joint.
    expect(built(boards).filter((b) => b.thicknessAxis === 'x')).toHaveLength(2);
    expect(overlaps(built(boards)).filter(([a, b]) => a.role !== 'back' && b.role !== 'back')).toEqual([]);
  });

  it('hangs the door on the fixed front, or on the cabinet side', () => {
    const door = (boards: CustomBoard[]) => boards.find((b) => b.role === 'door')!;
    expect([door(make()).hinge, door(make()).onFixed]).toEqual(['right', true]);
    expect([door(make({ hungOn: 'side' })).hinge, door(make({ hungOn: 'side' })).onFixed]).toEqual([
      'left',
      undefined,
    ]);
  });

  it('mirrors', () => {
    const boards = make({ side: 'left' });
    expect(span(boards, 'blind')).toEqual([[2, 252]]);
    expect(span(boards, 'door')).toEqual([[255, 598]]);
  });

  it('gives the extra width to the door when the box grows', () => {
    const wide = { ...params, W: 900 };
    expect(span(make(), 'blind', wide)).toEqual([[648, 898]]);
    expect(span(make(), 'door', wide)).toEqual([[2, 645]]);
  });

  it('keeps the gap between them when it is changed', () => {
    const changed = setGaps(params, make(), 'doorGap', 5);
    expect(span(changed.boards, 'door', changed.params)).toEqual([[2, 343]]);
  });

  it('replaces fronts already there, and is replaced by them', () => {
    const twice = make({ width: 200 }, make());
    expect(span(twice, 'blind')).toHaveLength(1);
    const doors = addDoorsOver(params, make(), slots(make()), 2, id);
    expect(doors.filter((b) => b.role === 'blind')).toEqual([]);
  });

  it('refuses widths that leave no door, and drawers in the way', () => {
    expect(make({ width: 560 })).toBe(open.boards);
    expect(make({ width: 10 })).toBe(open.boards);
    const drawers = addDrawers(params, open.boards, compartmentAt(params, built(open.boards), 300, 300)!, 2, id);
    expect(make({}, drawers)).toBe(drawers);
    // Nor do drawers go in behind one.
    const fixed = make();
    expect(addDrawers(params, fixed, compartmentAt(params, built(fixed), 300, 300)!, 2, id)).toBe(fixed);
  });
});
