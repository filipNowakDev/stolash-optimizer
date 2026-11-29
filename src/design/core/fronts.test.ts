import { describe, expect, it } from 'vitest';
import { hardwareLines, namesFor } from '../ui/names';
import { newBox } from './box';
import { buildCabinet } from './cabinet';
import { drill } from './drilling';
import { paint } from './finish';
import { dress, handleBoards, handleHoles, PLAIN_HANDLE, type Dressed } from './fronts';
import { toParts } from './toParts';

const two = { ...newBox('b').params, doors: 2 };
const boards = buildCabinet(two).boards!;
const bar = { ...PLAIN_HANDLE, name: 'bordo' };
const box: Dressed = {
  handles: { door: bar },
  fronts: { 'door-2': { handle: { ...PLAIN_HANDLE, type: 'tipon' } } },
};
const door = (n: number, from: Dressed = box) =>
  dress(boards, from).find((b) => b.id === `door-${n}`)!;

describe('handles', () => {
  it('come from the box unless a front has its own', () => {
    expect(door(1).handle!.type).toBe('bar');
    expect(door(2).handle!.type).toBe('tipon');
    expect(door(1, {}).handle).toBeUndefined();
    // Nothing but fronts takes one.
    expect(dress(boards, box).filter((b) => b.handle)).toHaveLength(2);
  });

  it('stand upright by the opening edge of a door, centred on its height', () => {
    // 600 wide: the left door hangs left, so it opens by its right edge.
    const [a, b] = handleHoles(door(1), 600);
    expect(a!.x).toBe(door(1).position.x + door(1).size.x - 40);
    expect(b!.x).toBe(a!.x);
    expect(b!.y - a!.y).toBe(160);
    expect((a!.y + b!.y) / 2).toBe(door(1).position.y + door(1).size.y / 2);
    const high = door(1, { handles: { door: { ...bar, place: 'top', fromEnd: 80 } } });
    expect(handleHoles(high, 600)[1]!.y).toBe(high.position.y + high.size.y - 80);
    expect(handleHoles(door(2), 600)).toEqual([]);
  });

  it('are level and centred on a drawer front', () => {
    const front = { ...door(1), role: 'drawerFront' as const };
    const [a, b] = handleHoles(front, 600);
    expect(a!.y).toBe(b!.y);
    expect((a!.x + b!.x) / 2).toBeCloseTo(front.position.x + front.size.x / 2, 0);
  });

  it('are drilled through the front and listed as bought', () => {
    const holes = drill(dress(boards, box), 600, 'confirmat').holes.filter((h) => h.kind === 'handle');
    expect(holes.map((h) => [h.board, h.d, h.depth, h.face])).toEqual([
      ['door-1', 5, null, '+z'],
      ['door-1', 5, null, '+z'],
    ]);
    expect(hardwareLines('en', dress(boards, box))).toEqual([
      '1 × bar handle, spacing 160 mm, bordo',
      '1 × Blum TIP-ON for a door (use hinges without a closing spring)',
    ]);
  });

  it('are drawn as a bar on two posts, no part of the cut list', () => {
    const drawn = handleBoards(dress(boards, box), 600);
    expect(drawn).toHaveLength(3);
    expect(drawn.every((b) => b.hardware && b.leaf!.hinge === 'left')).toBe(true);
    expect(toParts([...dress(boards, box), ...drawn], namesFor('en', ''))).toHaveLength(
      toParts(boards, namesFor('en', '')).length,
    );
  });
});

describe('a front of its own material', () => {
  const surface = { kind: 'mdf' as const, decor: 'Burgundy', colour: '#8a1f3d', grain: false };
  const own = dress(boards, { fronts: { 'door-2': { surface } } });
  const names = namesFor('en', '', undefined, [surface]);

  it('is listed and drawn apart from the others', () => {
    const doors = toParts(own, names).filter((p) => p.name === 'Door');
    expect(doors.map((p) => [p.material, p.quantity])).toEqual([
      ['Front board', 1],
      ['MDF Burgundy', 1],
    ]);
    // Lacquered MDF takes no banding.
    expect(doors[1]!.edges).toEqual({});
    expect(paint(own, undefined).find((b) => b.id === 'door-2')!.colour).toBe('#8a1f3d');
  });
});
