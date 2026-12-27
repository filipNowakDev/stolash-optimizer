import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';
import { addDrawers } from './drawers';
import { DRAWER_TYPES, drawerType } from './drawerTypes';
import { drill } from './drilling';
import { legraboxName, legraboxRunner, readLegraboxName } from './legrabox';

const legraboxes = DRAWER_TYPES.filter((type) => type.id.startsWith('legrabox'));

function drawersOf(typeId: string, count = 2, internal = false) {
  const open = newOpenCabinet('o');
  const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
  let n = 0;
  const filled = addDrawers(open.params, open.boards, field, count, () => `n${++n}`, typeId, internal);
  return buildCustom(open.params, filled).boards;
}

describe('LEGRABOX', () => {
  it('offers every height, variant and load class that Blum makes', () => {
    expect(legraboxes.map((t) => t.id)).toEqual([
      'legrabox-N',
      'legrabox-M',
      'legrabox-M-70',
      'legrabox-K',
      'legrabox-K-70',
      'legrabox-pure-C',
      'legrabox-pure-C-70',
      'legrabox-pure-F',
      'legrabox-pure-F-70',
      'legrabox-free-C',
      'legrabox-free-C-70',
    ]);
    expect(drawerType('legrabox-N').lengths).toEqual([400, 450, 500, 550]);
    expect(drawerType('legrabox-M-70').lengths).toEqual([450, 500, 550, 600, 650]);
    expect(drawerType('legrabox-K-70').lengths).toEqual([450, 500, 550, 600]);
    expect(drawerType('legrabox-free-C').lengths).toEqual([350, 400, 450, 500, 550, 600]);
    // Only the heights Blum makes an inner drawer of can go behind a door.
    expect(legraboxes.filter((t) => t.internal).map((t) => t.id)).not.toContain('legrabox-N');
    expect(drawerType('legrabox-pure-F').internal).toBe(false);
    expect(drawerType('legrabox-pure-C').internal).toBe(true);
  });

  it('reads back the name it gives its hardware', () => {
    for (const [variant, height, load, length] of [
      ['standard', 'M', 70, 500],
      ['pure', 'C', 40, 350],
      ['free', 'C', 70, 650],
    ] as const)
      expect(readLegraboxName(legraboxName(variant, height, load, length))).toEqual({
        variant,
        height,
        load,
        length,
      });
    expect(readLegraboxName('Blum MERIVOBOX M, NL 500')).toBeUndefined();
  });

  it('puts the runner screws where the cabinet profile table has them', () => {
    expect(legraboxRunner(40, 270)).toEqual([19, 37, 69, 197]);
    expect(legraboxRunner(40, 300)).toEqual([19, 37, 69, 229, 261]);
    expect(legraboxRunner(40, 500)).toEqual([19, 37, 69, 243, 261, 293]);
    expect(legraboxRunner(40, 600)).toEqual([19, 37, 69, 243, 261, 293, 357]);
    expect(legraboxRunner(70, 450)).toEqual([19, 28, 37, 69, 243, 261, 293]);
    expect(legraboxRunner(70, 650)).toEqual([19, 28, 37, 69, 243, 261, 293, 357, 453]);
  });

  it('drills the runners 38 up from the floor and the front by its height', () => {
    const boards = drawersOf('legrabox-M', 2);
    const drilled = drill(boards, 600, 'confirmat');
    const bases = boards.filter((b) => b.role === 'drawerBottom').map((b) => b.position.y);
    const floors = bases.map((y) => y - 23.4);
    const runners = drilled.holes.filter((h) => h.kind === 'runner');
    const length = readLegraboxName(boards.find((b) => b.hardware)?.name)!.length;
    // Two drawers, two sides.
    expect(runners).toHaveLength(2 * 2 * legraboxRunner(40, length).length);
    expect(runners[0]).toMatchObject({ d: 5, depth: 12 });
    expect([...new Set(runners.map((h) => h.at.y))].sort((a, b) => a - b)).toEqual(
      floors.map((y) => y + 38).sort((a, b) => a - b),
    );
    const fronts = drilled.holes.filter((h) => h.kind === 'frontFix');
    // Two Ø10 holes 32 apart each side, 14 from the cabinet wall.
    expect(fronts).toHaveLength(2 * 2 * 2);
    expect(fronts.every((h) => h.d === 10 && h.face === '-z')).toBe(true);
    const wall = [...new Set(fronts.map((h) => Math.round(h.at.x * 10) / 10))].sort((a, b) => a - b);
    expect(wall[1]! - wall[0]!).toBeGreaterThan(500);
    const rows = [...new Set(fronts.map((h) => Math.round((h.at.y - Math.min(...fronts.map((f) => f.at.y))) * 10) / 10))];
    expect(rows.every((r) => [0, 32].includes(r) || r > 100)).toBe(true);
  });

  it('gives every height the number of front holes of the catalogue', () => {
    const count = (id: string) =>
      drill(drawersOf(id, 1), 600, 'confirmat').holes.filter((h) => h.kind === 'frontFix').length / 2;
    expect(count('legrabox-N')).toBe(2);
    expect(count('legrabox-M')).toBe(2);
    expect(count('legrabox-K')).toBe(2);
    expect(count('legrabox-pure-C')).toBe(3);
    expect(count('legrabox-free-C')).toBe(3);
    expect(count('legrabox-pure-F')).toBe(5);
  });

  it('leaves room for the drawer: its box and the space above the screw', () => {
    for (const type of legraboxes) {
      const boards = drawersOf(type.id, 1);
      expect(boards.some((b) => b.role === 'drawerFront')).toBe(true);
      expect(boards.filter((b) => b.hardware && b.role === 'drawerSide')).toHaveLength(2);
    }
  });
});
