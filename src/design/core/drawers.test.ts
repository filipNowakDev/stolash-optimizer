import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt, compartments, deleteBoard, split } from './compartments';
import { buildCustom, overlaps, type CustomBoard, type CustomParams } from './custom';
import { addDrawers } from './drawers';
import { toParts, type Names } from './toParts';

const roles = ['side', 'top', 'bottom', 'rail', 'shelf', 'back', 'door', 'panel', 'blind', 'drawerFront', 'drawerSide', 'drawerEnd', 'drawerBottom', 'drawerBack'] as const;
const names: Names = {
  roles: Object.fromEntries(roles.map((r) => [r, r])) as Names['roles'],
  materials: { carcass: 'carcass', front: 'front', back: 'hdf' },
};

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
const drawers = (count: number, boards = open.boards) =>
  addDrawers(params, boards, field(boards, 300, 300), count, id);
const of = (boards: CustomBoard[], role: string, at: CustomParams = params) =>
  built(boards, at).filter((b) => b.role === role);
const clashes = (boards: CustomBoard[], at: CustomParams = params) =>
  overlaps(built(boards, at))
    .filter(([a, b]) => a.role !== 'back' && b.role !== 'back')
    .map(([a, b]) => `${a.role}/${b.role}`);

describe('drawers', () => {
  it('stacks equal fronts with runner space beside each box', () => {
    const boards = drawers(3);
    expect(of(boards, 'drawerFront').map((f) => f.size.x)).toEqual([596, 596, 596]);
    for (const front of of(boards, 'drawerFront')) expect(front.size.y).toBeCloseTo(236.5, 6);
    // One row each in the cut list.
    const parts = toParts(built(boards), names);
    expect(parts.filter((p) => p.name === 'drawerFront').map((p) => p.quantity)).toEqual([3]);
    const [left, right] = of(boards, 'drawerSide');
    expect(left!.position.x).toBe(18 + 13);
    expect(right!.position.x + right!.size.x).toBe(600 - 18 - 13);
    // 560 deep less the back and the space behind leaves room for a 500 runner.
    expect(left!.size.z).toBe(500);
    expect(of(boards, 'drawerBottom')[0]!.size).toEqual({ x: 538, y: 3, z: 500 });
    expect(clashes(boards)).toEqual([]);
    // The boxes are alike.
    const heights = of(boards, 'drawerSide').map((s) => Math.round(s.size.y * 10) / 10);
    expect(new Set(heights).size).toBe(1);
  });

  it('keeps fronts near equal and evenly spaced in a taller box', () => {
    const tall = { ...params, H: 1200 };
    const [a, b, c] = of(drawers(3), 'drawerFront', tall).sort((x, y) => x.position.y - y.position.y);
    for (const front of [a!, b!, c!]) expect(front.size.y).toBeGreaterThan(385);
    expect(b!.position.y - (a!.position.y + a!.size.y)).toBeCloseTo(3, 0);
    expect(clashes(drawers(3), tall)).toEqual([]);
  });

  it('follows the box size, keeping the runner length', () => {
    const bigger = { ...params, W: 800, H: 900, D: 700 };
    const boards = drawers(3);
    expect(clashes(boards, bigger)).toEqual([]);
    expect(of(boards, 'drawerFront', bigger)[0]!.size.x).toBe(796);
    expect(of(boards, 'drawerSide', bigger)[0]!.size.z).toBe(500);
  });

  it('leaves the compartments as they were', () => {
    expect(compartments(params, built(drawers(4)))).toHaveLength(1);
  });

  it('does nothing where they do not fit', () => {
    expect(drawers(12)).toBe(open.boards);
    expect(addDrawers({ ...params, D: 200 }, open.boards, field(open.boards, 300, 300), 1, id)).toBe(
      open.boards,
    );
  });

  it('is deleted whole', () => {
    const boards = drawers(2);
    const side = boards.find((b) => b.role === 'drawerSide')!;
    expect(deleteBoard(params, boards, side.id)).toHaveLength(open.boards.length + 6);
  });

  it('fits a compartment beside a divider', () => {
    const halves = split(params, open.boards, field(open.boards, 300, 300), 'x', 300, 20, 'mid');
    const boards = addDrawers(params, halves, field(halves, 450, 300), 2, id);
    expect(of(boards, 'drawerFront')[0]!.position.x).toBe(301.5);
    expect(clashes(boards)).toEqual([]);
  });
});

describe('Blum MERIVOBOX', () => {
  const metal = (count: number, height: 'N' | 'M' | 'K' | 'E', at = params) =>
    addDrawers(at, open.boards, field(open.boards, 300, 300), count, id, `merivobox-${height}`);
  const wood = (boards: CustomBoard[]) =>
    toParts(built(boards), names).map((p) => [p.name, p.length, p.width, p.thickness, p.quantity]);

  it('cuts a base and a back to the catalogue sizes', () => {
    // 564 inside: width 513. Inside depth 557 takes NL 550, so the base is 524.
    const parts = wood(metal(3, 'M'));
    expect(parts).toContainEqual(['drawerBottom', 513, 524, 16, 3]);
    expect(parts).toContainEqual(['drawerBack', 513, 83, 16, 3]);
    expect(parts.map((p) => p[0])).not.toContain('drawerSide');
    expect(clashes(metal(3, 'M'))).toEqual([]);
  });

  it.each([
    ['N', 60.5],
    ['M', 83],
    ['K', 121],
    ['E', 184],
  ] as const)('has its own back height for %s', (height, back) => {
    expect(of(metal(1, height), 'drawerBack')[0]!.size.y).toBeCloseTo(back, 6);
  });

  it('takes the nominal length from the depth', () => {
    const shallow = metal(1, 'M', { ...params, D: 305 });
    // 302 inside takes 270 but not 300, which needs 303.
    expect(shallow.find((b) => b.hardware)!.name).toBe('Blum MERIVOBOX M, NL 270');
  });

  it('refuses what does not fit', () => {
    // Four E drawers need 4 × 209 of height.
    expect(metal(4, 'E')).toBe(open.boards);
    // The shortest N runner is 400.
    expect(metal(1, 'N', { ...params, D: 380 })).toBe(open.boards);
  });
});

