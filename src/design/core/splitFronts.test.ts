import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { FACTORY_CABINET } from './cabinet';
import { setGaps } from './gaps';
import { buildCustom } from './custom';
import type { Board } from './cabinet';
import { compartmentAt, setShelves, split } from './compartments';
import { addDrawers } from './drawers';
import { addDoorsOver, slotAt } from './openings';
import { setSplit, splitAtBoard } from './splitBox';

const overlap = (a: Board, b: Board) =>
  (['x', 'y', 'z'] as const).every(
    (k) => Math.min(a.position[k] + a.size[k], b.position[k] + b.size[k]) - Math.max(a.position[k], b.position[k]) > 1e-6,
  );
const FRONTS = ['door', 'drawerFront'];

/** Drawers under, inner drawers behind a door over them, a fixed shelf between. */
const drawn = (gaps: { doorGap?: number; reveal?: number } = {}) => {
  const open = newOpenCabinet('o', { ...FACTORY_CABINET, ...gaps });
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

describe('changing the gaps of a project', () => {
  const fresh = (gaps: { doorGap?: number; reveal?: number }, split: boolean) => {
    const { params, boards } = drawn(gaps);
    return split ? splitAtBoard(params, boards, 'mid')! : { params, boards };
  };
  it.each([
    ['doorGap', 5],
    ['reveal', 4],
  ] as const)('regenerates the fronts as if made with that %s, split or not', (field, value) => {
    for (const split of [false, true]) {
      const before = fresh({}, split);
      const changed = setGaps(before.params, before.boards, field, value);
      const want = fresh({ [field]: value }, split);
      const got = buildCustom(changed.params, changed.boards).boards;
      expect(placesOf(got), `${field} ${split}`).toEqual(placesOf(buildCustom(want.params, want.boards).boards));
    }
  });
});

describe('compartments that the joint shrinks', () => {
  it('lay their drawers out again inside what is left', () => {
    const { params, boards } = drawn();
    const made = splitAtBoard(params, boards, 'mid')!;
    const built = buildCustom(made.params, made.boards).boards;
    const wieniec = built.filter((b) => b.id === 'top-lower' || b.id === 'bottom-upper');
    const parts = built.filter((b) => b.drawer && b.role !== 'drawerFront');
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) for (const w of wieniec) expect(overlap(p, w), `${p.id} ${w.id}`).toBe(false);
  });

  it('spread their shelves over the new height', () => {
    const open = newOpenCabinet('o');
    const { params } = open;
    let n = 0;
    const id = () => `s${++n}`;
    let boards = open.boards;
    const build = () => buildCustom(params, boards).boards;
    boards = split(params, boards, compartmentAt(params, build(), 300, 300)!, 'y', 400, 0, 'mid');
    boards = setShelves(params, boards, compartmentAt(params, build(), 300, 150)!, 2, id);
    boards = setShelves(params, boards, compartmentAt(params, build(), 300, 600)!, 2, id);
    const made = splitAtBoard(params, boards, 'mid')!;
    const built = buildCustom(made.params, made.boards).boards;
    const shelves = built.filter((b) => b.removable).sort((a, b) => a.position.y - b.position.y);
    expect(shelves).toHaveLength(4);
    const floor = built.find((b) => b.id === 'bottom')!;
    const ceiling = built.find((b) => b.id === 'top-lower')!;
    const [a, b] = shelves;
    const t = params.T;
    const lowSpace = (ceiling.position.y - (floor.position.y + floor.size.y) - 2 * t) / 3;
    expect(a!.position.y).toBeCloseTo(floor.position.y + floor.size.y + lowSpace);
    expect(b!.position.y).toBeCloseTo(a!.position.y + t + lowSpace);
    const upper = built.find((x) => x.id === 'bottom-upper')!;
    const top = built.find((x) => x.id === 'top')!;
    const highSpace = (top.position.y - (upper.position.y + upper.size.y) - 2 * t) / 3;
    expect(shelves[2]!.position.y).toBeCloseTo(upper.position.y + upper.size.y + highSpace);
  });
});
