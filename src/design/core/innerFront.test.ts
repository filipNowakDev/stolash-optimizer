import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { LocalLibrary } from '../../store/LibraryStore';
import { compartmentAt } from './compartments';
import { buildCustom, overlaps, type CustomBoard } from './custom';
import { addDrawers } from './drawers';
import { addDoorsOver, slotAt } from './openings';
import { toParts, type Names } from './toParts';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const built = (boards: CustomBoard[], at = params) => {
  const result = buildCustom(at, boards);
  expect(result.errors).toEqual([]);
  return result.boards;
};
const field = () => compartmentAt(params, built(open.boards), 300, 300)!;
const items = (boards: CustomBoard[], at = params) =>
  built(boards, at)
    .filter((b) => b.item)
    .map((b) => [b.item, b.size.x]);
const inner = (height: 'M' | 'K' | 'E', kind?: 'rail' | 'full') =>
  addDrawers(params, open.boards, field(), 1, id, `merivobox-${height}`, true, kind);

describe('the front of an internal MERIVOBOX drawer', () => {
  it.each(['M', 'K'] as const)('is a metal front piece for %s', (height) => {
    // 564 inside the cabinet.
    expect(items(inner(height))).toEqual([['frontPiece', 438]]);
  });

  it('has a rail or a full glass front for E', () => {
    expect(items(inner('E', 'rail'))).toEqual([
      ['frontPiece', 438],
      ['gallery', 453],
    ]);
    const full = inner('E', 'full');
    expect(items(full)).toEqual([
      ['frontPieceGroove', 438],
      ['glass', 460],
    ]);
    expect(built(full).find((b) => b.item === 'glass')!.size.y).toBe(142.5);
  });

  it('follows the width and does not clash', () => {
    const boards = inner('E', 'full');
    const wide = { ...params, W: 900 };
    expect(items(boards, wide)[0]).toEqual(['frontPieceGroove', 738]);
    const clashing = overlaps(built(boards)).filter(([a, b]) => !a.drawer || !b.drawer);
    expect(clashing.filter(([a, b]) => a.role !== 'back' && b.role !== 'back')).toEqual([]);
  });

  it('is added when a door goes over drawers that had their own fronts', () => {
    const outer = addDrawers(params, open.boards, field(), 2, id, 'merivobox-M');
    expect(items(outer)).toEqual([]);
    const boards = addDoorsOver(params, outer, [slotAt(params, built(outer), 300, 100)!], 1, id);
    expect(items(boards)).toEqual([['frontPiece', 438]]);
  });

  it('is filled in when a box saved without it is loaded', async () => {
    const older = inner('M').filter((b) => !b.item);
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    } as Storage;
    const library = new LocalLibrary(storage);
    await library.saveDraft({ ...open, boards: older });
    const loaded = library.loadDraft()!;
    expect(loaded.template === 'custom' && items(loaded.boards)).toEqual([['frontPiece', 438]]);
    // Loading twice gives the very same boards.
    expect(library.loadDraft()).toEqual(loaded);
  });

  it('is bought, not cut', () => {
    const names = { roles: {}, materials: {} } as unknown as Names;
    const parts = toParts(built(inner('E', 'rail')), names);
    // Only the wooden base and back of the drawer join the carcass parts.
    expect(parts.filter((p) => p.thickness === 16)).toHaveLength(2);
    expect(parts.some((p) => p.thickness === 12 || p.thickness === 8)).toBe(false);
  });
});
