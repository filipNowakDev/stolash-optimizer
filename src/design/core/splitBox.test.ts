import { describe, expect, it } from 'vitest';
import { toCustom, newBox } from './box';
import { FACTORY_CABINET, type Board } from './cabinet';
import { buildCustom } from './custom';
import { setLegs } from './legs';
import { canSplit, setSplit, splitAtBoard } from './splitBox';
import { newWardrobe } from './wardrobe';

const names = { divider: 'divider', plinth: 'plinth' };
const geometry = (boards: Board[]) =>
  Object.fromEntries(
    boards.map((b) => [b.id, [...Object.values(b.position), ...Object.values(b.size)].map((v) => Math.round(v * 1e6) / 1e6)]),
  );
const overlap = (a: Board, b: Board) =>
  (['x', 'y', 'z'] as const).every(
    (k) => Math.min(a.position[k] + a.size[k], b.position[k] + b.size[k]) - Math.max(a.position[k], b.position[k]) > 1e-9,
  );

describe('splitting a custom box', () => {
  const wardrobe = newWardrobe('w', names);

  it('cuts the sides, divider and back of a wardrobe, doubles the top, and leaves the doors', () => {
    const made = setSplit(wardrobe.params, wardrobe.boards, 1000)!;
    const built = buildCustom(made.params, made.boards);
    expect(built.errors).toEqual([]);
    const get = (id: string) => built.boards.find((b) => b.id === id)!;
    for (const id of ['side-left', 'divider', 'back']) {
      expect(get(id).position.y + get(id).size.y, id).toBeLessThanOrEqual(1000);
      expect(get(`${id}-upper`).position.y, id).toBeGreaterThanOrEqual(1000);
    }
    const doors = (list: Board[]) => list.filter((b) => b.role === 'door').map((b) => [b.id, ...Object.values(b.position), ...Object.values(b.size)]);
    expect(doors(built.boards)).toEqual(doors(buildCustom(wardrobe.params, wardrobe.boards).boards));
    expect(get('top-lower').position.y).toBe(982);
    expect(get('bottom-upper').position.y).toBe(1000);
  });

  it('puts the box back together for 0', () => {
    const before = geometry(buildCustom(wardrobe.params, wardrobe.boards).boards);
    const split = setSplit(wardrobe.params, wardrobe.boards, 1000)!;
    const back = setSplit(split.params, split.boards, 0)!;
    expect(geometry(buildCustom(back.params, back.boards).boards)).toEqual(before);
  });

  it('can be moved, on legs too', () => {
    const split = setSplit(wardrobe.params, wardrobe.boards, 1000)!;
    const moved = setSplit(split.params, split.boards, 1200)!;
    const built = buildCustom(moved.params, moved.boards).boards;
    expect(built.find((b) => b.id === 'bottom-upper')!.position.y).toBe(1200);
    const legged = setLegs(wardrobe.params, wardrobe.boards, 100);
    const onLegs = setSplit(legged.params, legged.boards, 1000)!;
    const boards = buildCustom(onLegs.params, onLegs.boards).boards;
    expect(boards.find((b) => b.id === 'bottom-upper')!.position.y).toBe(900);
    const solid = boards.filter((b) => !b.hardware && !['back', 'door'].includes(b.role));
    for (const [i, a] of solid.entries()) for (const b of solid.slice(i + 1)) expect(overlap(a, b), `${a.id} ${b.id}`).toBe(false);
  });

  it('refuses a joint that leaves no room', () => {
    expect(setSplit(wardrobe.params, wardrobe.boards, 50)).toBeNull();
    expect(setSplit(wardrobe.params, wardrobe.boards, 2190)).toBeNull();
  });

  it('undoes the split of a converted carcass', () => {
    const box = toCustom({ ...newBox('a'), params: { ...FACTORY_CABINET, split: 400, shelves: 0, doors: 2 } }, 'b');
    expect(canSplit(box.boards)).toBe(true);
    const plain = toCustom({ ...newBox('a'), params: { ...FACTORY_CABINET, shelves: 0, doors: 2 } }, 'c');
    const joined = setSplit(box.params, box.boards, 0)!;
    expect(geometry(buildCustom(joined.params, joined.boards).boards)).toEqual(
      geometry(buildCustom(plain.params, plain.boards).boards),
    );
    const again = setSplit(box.params, box.boards, 400)!;
    expect(geometry(buildCustom(again.params, again.boards).boards)).toEqual(
      geometry(buildCustom(box.params, box.boards).boards),
    );
  });
});

describe('turning a board into the joint', () => {
  // A carcass converted to boards, with one fixed shelf across it.
  const base = toCustom({ ...newBox('a'), params: { ...FACTORY_CABINET, shelves: 1, shelfType: 'fixed', doors: 0 } }, 'b');
  it('centres the double top on the shelf', () => {
    const made = splitAtBoard(base.params, base.boards, 'shelf-1')!;
    const built = buildCustom(made.params, made.boards);
    expect(built.errors).toEqual([]);
    expect(built.boards.some((b) => b.id === 'shelf-1')).toBe(false);
    const shelf = buildCustom(base.params, base.boards).boards.find((b) => b.id === 'shelf-1')!;
    const centre = shelf.position.y + shelf.size.y / 2;
    expect(built.boards.find((b) => b.id === 'bottom-upper')!.position.y).toBeCloseTo(centre);
    expect(built.boards.find((b) => b.id === 'top-lower')!.position.y + 18).toBeCloseTo(centre);
    const solid = built.boards.filter((b) => !b.hardware && b.role !== 'back');
    for (const [i, a] of solid.entries()) for (const b of solid.slice(i + 1)) expect(overlap(a, b), `${a.id} ${b.id}`).toBe(false);
  });

  it('is not offered for the bottom or top of the box, or twice', () => {
    expect(splitAtBoard(base.params, base.boards, 'bottom')).toBeNull();
    expect(splitAtBoard(base.params, base.boards, 'top')).toBeNull();
    const once = splitAtBoard(base.params, base.boards, 'shelf-1')!;
    expect(splitAtBoard(once.params, once.boards, 'bottom-upper')).toBeNull();
  });
});
