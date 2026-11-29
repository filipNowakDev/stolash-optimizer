import { describe, expect, it } from 'vitest';
import { newBox, newOpenCabinet, toCustom } from './box';
import { buildCabinet, FACTORY_CABINET, type CarcassParams } from './cabinet';
import { addShelves, compartmentAt, split } from './compartments';
import { buildCustom, type CustomBoard, type CustomParams } from './custom';
import { addDrawers } from './drawers';
import { setGaps } from './gaps';
import { addDoorsOver, slotAt } from './openings';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const built = (p: CustomParams, boards: CustomBoard[]) => {
  const result = buildCustom(p, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const field = (boards: CustomBoard[], x = 300, y = 300) =>
  compartmentAt(params, built(params, boards), x, y)!;
const rect = (p: CustomParams, boards: CustomBoard[], role: string) =>
  built(p, boards)
    .filter((b) => b.role === role)
    .map((b) => [b.position.x, b.size.x, b.position.y, b.size.y].map((v) => Math.round(v * 100) / 100));

const doors = addDoorsOver(params, open.boards, [slotAt(params, built(params, open.boards), 300, 300)!], 2, id);

describe('configurable gaps', () => {
  it('start at the workshop usual 2 round and 3 between', () => {
    expect(rect(params, doors, 'door')).toEqual([
      [2, 296.5, 2, 716],
      [301.5, 296.5, 2, 716],
    ]);
  });

  it('moves existing doors, outer edges with the reveal and inner ones with the gap', () => {
    const round = setGaps(params, doors, 'reveal', 4);
    expect(rect(round.params, round.boards, 'door')).toEqual([
      [4, 294.5, 4, 712],
      [301.5, 294.5, 4, 712],
    ]);
    const between = setGaps(round.params, round.boards, 'doorGap', 1);
    expect(rect(between.params, between.boards, 'door')).toEqual([
      [4, 295.5, 4, 712],
      [300.5, 295.5, 4, 712],
    ]);
    // Back to where they were, even by way of nought.
    let back = setGaps(between.params, between.boards, 'reveal', 0);
    back = setGaps(back.params, back.boards, 'reveal', 2);
    back = setGaps(back.params, back.boards, 'doorGap', 3);
    expect(rect(back.params, back.boards, 'door')).toEqual(rect(params, doors, 'door'));
  });

  it('is used for fronts added afterwards', () => {
    const wide = setGaps(params, open.boards, 'doorGap', 5);
    const boards = addDrawers(wide.params, wide.boards, field(wide.boards), 2, id);
    const [a, b] = built(wide.params, boards)
      .filter((f) => f.role === 'drawerFront')
      .sort((x, y) => x.position.y - y.position.y);
    expect(b!.position.y - (a!.position.y + a!.size.y)).toBeCloseTo(5, 6);
  });

  it('moves drawer fronts already there', () => {
    const boards = addDrawers(params, open.boards, field(open.boards), 3, id);
    const { params: p, boards: changed } = setGaps(params, boards, 'doorGap', 4);
    const fronts = built(p, changed)
      .filter((f) => f.role === 'drawerFront')
      .sort((x, y) => x.position.y - y.position.y);
    for (let i = 1; i < 3; i++)
      expect(fronts[i]!.position.y - (fronts[i - 1]!.position.y + fronts[i - 1]!.size.y)).toBeCloseTo(4, 6);
  });

  it('shares a divider between two doors by half the gap each', () => {
    const halves = split(params, open.boards, field(open.boards), 'x', 300, 20, 'mid');
    let boards = addDoorsOver(params, halves, [slotAt(params, built(params, halves), 100, 300)!], 1, id);
    boards = addDoorsOver(params, boards, [slotAt(params, built(params, boards), 400, 300)!], 1, id);
    const changed = setGaps(params, boards, 'doorGap', 5);
    const [a, b] = built(changed.params, changed.boards).filter((d) => d.role === 'door');
    expect(b!.position.x - (a!.position.x + a!.size.x)).toBeCloseTo(5, 6);
  });

  it.each([
    { doors: 2 },
    { doors: 1, blind: 'left', W: 1000 },
    { doors: 2, doorMount: 'inset' },
  ] as Partial<CarcassParams>[])('agrees with the parametric box: %o', (change) => {
    const carcass = { ...FACTORY_CABINET, ...change };
    const custom = toCustom({ ...newBox('c'), params: carcass }, 'd');
    let result = setGaps(custom.params, custom.boards, 'reveal', 3);
    result = setGaps(result.params, result.boards, 'doorGap', 4);
    const expected = buildCabinet({ ...carcass, reveal: 3, doorGap: 4 }).boards!;
    const fronts = (list: { role: string; position: object; size: object }[]) =>
      list
        .filter((b) => ['door', 'blind'].includes(b.role))
        .map((b) => [...Object.values(b.position), ...Object.values(b.size)].map((v: number) => Math.round(v * 100) / 100));
    expect(fronts(built(result.params, result.boards))).toEqual(fronts(expected));
  });

  it('changes removable shelves, leaving fixed ones', () => {
    const shelved = addShelves(params, open.boards, field(open.boards), 1, () => 'sh');
    const wide = setGaps(params, shelved, 'shelfClearance', 2);
    expect(rect(wide.params, wide.boards, 'shelf')[0]!.slice(0, 2)).toEqual([20, 560]);
    const back = setGaps(wide.params, wide.boards, 'shelfSetback', 30);
    const shelf = built(back.params, back.boards).find((b) => b.id === 'sh')!;
    expect(shelf.position.z + shelf.size.z).toBe(530);
  });

  it('refuses nonsense', () => {
    expect(setGaps(params, doors, 'reveal', -1).boards).toBe(doors);
    expect(setGaps(params, doors, 'doorGap', 500).boards).toBe(doors);
  });
});
