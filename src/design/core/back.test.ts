import { describe, expect, it } from 'vitest';
import { backOf, setBack, takesBack, type BackSpec } from './back';
import { newCustomBox, newOpenCabinet, toCustom, newBox } from './box';
import { buildCabinet, FACTORY_CABINET } from './cabinet';
import { addShelves, compartmentAt } from './compartments';
import { buildCustom, overlaps, type CustomBoard } from './custom';
import { newWardrobe } from './wardrobe';

const open = newOpenCabinet('o');
const { params } = open;
const shelved = addShelves(params, open.boards, compartmentAt(params, buildCustom(params, open.boards).boards, 300, 300)!, 1, () => 'sh');

const built = (boards: CustomBoard[]) => {
  const result = buildCustom(params, boards);
  expect(result.errors).toEqual([]);
  return new Map(result.boards.map((b) => [b.id, b]));
};
const depth = (boards: CustomBoard[], id: string) => {
  const b = built(boards).get(id)!;
  return [b.position.z, b.position.z + b.size.z];
};
const size = (boards: CustomBoard[]) => {
  const back = built(boards).get('back')!;
  return [back.position.x, back.size.x, back.size.y, back.position.z];
};

const SPECS: BackSpec[] = [
  { style: 'overlay', margin: 0 },
  { style: 'rebate', width: 8 },
  { style: 'groove', offset: 16, depth: 8 },
  { style: 'none' },
];

describe('the back of a custom box', () => {
  it('is overlaid to begin with', () => {
    expect(backOf(params, open.boards)).toEqual({ style: 'overlay', margin: 0 });
  });

  it('sits flush in a rebate, inside full depth sides', () => {
    const boards = setBack(params, shelved, { style: 'rebate', width: 8 });
    // 564 inside, 7.5 more into each side.
    expect(size(boards)).toEqual([10.5, 579, 699, 0]);
    expect(depth(boards, 'side-left')).toEqual([0, 560]);
    expect(depth(boards, 'sh')).toEqual([3, 540]);
  });

  it('goes in a slot some way from the rear edge', () => {
    const boards = setBack(params, shelved, { style: 'groove', offset: 16, depth: 8 });
    expect(size(boards)).toEqual([10.5, 579, 699, 16]);
    expect(depth(boards, 'side-left')).toEqual([0, 560]);
    expect(depth(boards, 'sh')).toEqual([19, 540]);
  });

  it('reads back every choice and can return from it', () => {
    let boards = shelved;
    for (const spec of [...SPECS, ...[...SPECS].reverse()]) {
      boards = setBack(params, boards, spec);
      expect(backOf(params, boards)).toEqual(spec);
      expect(buildCustom(params, boards).errors).toEqual([]);
    }
    expect(depth(boards, 'side-left')).toEqual(depth(shelved, 'side-left'));
    expect(depth(boards, 'sh')).toEqual(depth(shelved, 'sh'));
  });

  it('matches what the parametric box builds', () => {
    for (const back of ['rebate', 'groove', 'overlay'] as const) {
      const carcass = { ...FACTORY_CABINET, back };
      const custom = toCustom({ ...newBox('c'), params: carcass }, 'd');
      const round = (list: { id: string; position: object; size: object }[]) =>
        list.map((b) => [b.id, ...[...Object.values(b.position), ...Object.values(b.size)].map((v: number) => Math.round(v * 1e6) / 1e6)]);
      expect(round(buildCustom(custom.params, custom.boards).boards)).toEqual(round(buildCabinet(carcass).boards!));
      expect(backOf(custom.params, custom.boards).style).toBe(back);
    }
  });

  it('works round a plinth, in the wardrobe', () => {
    const wardrobe = newWardrobe('w', { divider: 'D', plinth: 'P' });
    const boards = setBack(wardrobe.params, wardrobe.boards, { style: 'rebate', width: 8 });
    const result = buildCustom(wardrobe.params, boards);
    expect(result.errors).toEqual([]);
    const back = result.boards.find((b) => b.id === 'back')!;
    // From just into the raised bottom, not from the floor.
    expect(back.position.y).toBe(80 + 18 - 7.5);
    expect(
      overlaps(result.boards.filter((b) => b.role !== 'back')),
    ).toEqual([]);
  });

  it('refuses impossible numbers and boxes with nothing to fit to', () => {
    expect(setBack(params, open.boards, { style: 'rebate', width: 18 })).toBe(open.boards);
    expect(setBack(params, open.boards, { style: 'groove', offset: 0, depth: 8 })).toBe(open.boards);
    expect(takesBack(params, newCustomBox('e').boards)).toBe(false);
  });
});
