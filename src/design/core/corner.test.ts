import { describe, expect, it } from 'vitest';
import { newCornerBox, toCustom } from './box';
import { buildCabinet, type Board, type CarcassParams } from './cabinet';
import { buildCustom, overlaps } from './custom';

const corner = newCornerBox('c').params;

const built = (change: Partial<CarcassParams> = {}) => {
  const { boards, errors } = buildCabinet({ ...corner, ...change });
  expect(errors).toEqual([]);
  return boards!;
};
const find = (boards: Board[], id: string) => boards.find((b) => b.id === id)!;
const across = (b: Board) => [b.position.x, b.position.x + b.size.x];
const clashes = (boards: Board[]) =>
  overlaps(boards)
    .map(([a, b]) => `${a.id}/${b.id}`)
    .filter((pair) => !pair.endsWith('/back'));

describe('a corner cupboard', () => {
  it('has a blind front beside the door and nothing dividing the inside', () => {
    const boards = built();
    expect(across(find(boards, 'blind'))).toEqual([2, 600]);
    expect(across(find(boards, 'door-1'))).toEqual([603, 1098]);
    expect(boards.filter((b) => b.thicknessAxis === 'x').map((b) => b.id)).toEqual([
      'side-left',
      'side-right',
    ]);
    expect(find(boards, 'shelf-1').size.x).toBe(1062);
    expect(clashes(boards)).toEqual([]);
  });

  it('mirrors to the right', () => {
    const boards = built({ blind: 'right' });
    expect(across(find(boards, 'blind'))).toEqual([500, 1098]);
    expect(across(find(boards, 'door-1'))).toEqual([2, 497]);
  });

  it('can have the blind front inside, with the door over its edge', () => {
    const boards = built({ blindMount: 'behind' });
    const blind = find(boards, 'blind');
    expect([across(blind), blind.position.z, blind.material]).toEqual([[18, 600], 542, 'carcass']);
    expect(find(boards, 'door-1').position.x).toBe(584);
    expect(clashes(boards)).toEqual([]);
  });

  it('keeps shelves clear of a blind front inside', () => {
    const { errors } = buildCabinet({ ...corner, blindMount: 'behind', shelfSetback: 10 });
    expect(errors).toEqual([{ field: 'shelfSetback', reason: 'setback' }]);
  });

  it.each([
    {},
    { blind: 'right' },
    { blindMount: 'behind' },
    { blind: 'right', blindMount: 'behind', doors: 2 },
    { doorMount: 'inset', doors: 2 },
  ] as Partial<CarcassParams>[])('converts to the same custom boards: %o', (change) => {
    const params = { ...corner, ...change };
    const custom = toCustom({ ...newCornerBox('c'), params }, 'd');
    const round = (boards: Board[]) =>
      boards.map((b) => [
        b.id,
        ...[...Object.values(b.position), ...Object.values(b.size)].map(
          (v) => Math.round(v * 1e6) / 1e6,
        ),
      ]);
    const converted = buildCustom(custom.params, custom.boards);
    expect(converted.errors).toEqual([]);
    expect(round(converted.boards)).toEqual(round(buildCabinet(params).boards!));
  });
});
