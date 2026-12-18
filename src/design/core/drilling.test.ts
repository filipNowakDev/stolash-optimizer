import { upright, type Element } from './elements';
import { describe, expect, it } from 'vitest';
import { namesFor } from '../ui/names';
import { newBox, newOpenCabinet } from './box';
import { buildCabinet } from './cabinet';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';
import { addDrawers } from './drawers';
import { alongJoint, drill } from './drilling';
import { hingeCount } from './hinges';
import { elements, fixings } from './elements';

const cabinet = buildCabinet(newBox('b').params).boards!;
const found = (joint: 'confirmat' | 'confirmatDowel' = 'confirmat') => drill(cabinet, 600, joint);
const on = (board: string, kind: string, joint?: 'confirmatDowel') =>
  found(joint).holes.filter((h) => h.board === board && h.kind === kind);

describe('drilling a cabinet', () => {
  it('places fixings 50 from the ends of a joint, three on a deep one', () => {
    expect(alongJoint(300, 'confirmat').confirmats).toEqual([50, 250]);
    expect(alongJoint(557, 'confirmat').confirmats).toEqual([50, 278.5, 507]);
    expect(alongJoint(557, 'confirmatDowel')).toEqual({
      confirmats: [50, 507],
      dowels: [82, 278.5, 475],
    });
  });

  it('keeps joint holes whole spindles apart, 37 from the fence', () => {
    expect(alongJoint(557, 'confirmat', true).confirmats).toEqual([37, 293, 517]);
    expect(alongJoint(557, 'confirmatDowel', true)).toEqual({
      confirmats: [37, 517],
      dowels: [69, 293, 485],
    });
    // A drawer wall: two spindles, centred.
    expect(alongJoint(81, 'confirmat', true).confirmats).toEqual([24.5, 56.5]);
    const drilled = drill(cabinet, 600, 'confirmatDowel', true).holes;
    const bottom = cabinet.find((b) => b.id === 'bottom')!;
    const front = bottom.position.z + bottom.size.z;
    // Counted from the front edge, which goes against the fence.
    const depths = drilled
      .filter((h) => h.board === 'bottom')
      .map((h) => front - h.at.z);
    expect(Math.min(...depths)).toBe(37);
    expect(depths.every((d) => (d - 37) % 32 === 0)).toBe(true);
  });

  it('puts shelf pin rows on the grid with the hinge plates', () => {
    const holes = drill(cabinet, 600, 'confirmat', true).holes.filter((h) => h.board === 'side-left');
    const front = 560;
    for (const hole of holes.filter((h) => h.kind === 'pin' || h.kind === 'plate'))
      expect((front - hole.at.z - 37) % 32).toBe(0);
  });

  it('screws through the sides into the ends of the top and bottom', () => {
    const through = on('side-left', 'confirmat');
    // Bottom and top, three screws each, entered from outside.
    expect(through).toHaveLength(6);
    expect(through.every((h) => h.face === '-x' && h.at.x === 0 && h.depth === null)).toBe(true);
    expect([...new Set(through.map((h) => h.at.y))]).toEqual([9, 711]);
    const pilots = on('bottom', 'pilot');
    expect(pilots).toHaveLength(6);
    expect(pilots[0]).toMatchObject({ d: 5, depth: 40 });
    expect(pilots.map((h) => h.at.x).sort((a, b) => a - b)[0]).toBe(18);
  });

  it('adds dowels when asked', () => {
    expect(on('side-left', 'dowel')).toEqual([]);
    const dowels = on('side-left', 'dowel', 'confirmatDowel');
    expect(dowels).toHaveLength(6);
    expect(dowels.every((h) => h.face === '+x' && h.depth === 13)).toBe(true);
    expect(fixings(found('confirmatDowel'))).toMatchObject({ confirmats: 8, dowels: 12 });
  });

  it('drills shelf pins 37 from the edges of the shelf, not screws', () => {
    const pins = on('side-left', 'pin');
    const shelf = cabinet.find((b) => b.role === 'shelf')!;
    // Front and rear, and no more unless spare ones are asked for.
    expect(pins).toHaveLength(2);
    const spare = drill(cabinet, 600, 'confirmat', false, true);
    expect(spare.holes.filter((h) => h.board === 'side-left' && h.kind === 'pin')).toHaveLength(6);
    expect([found().pins, spare.pins]).toEqual([4, 4]);
    expect([...new Set(pins.map((h) => h.at.z))].sort((a, b) => a - b)).toEqual([
      shelf.position.z + 37,
      shelf.position.z + shelf.size.z - 37,
    ]);
    expect(on('shelf-1', 'pilot')).toEqual([]);
  });

  it('drills cups in the door and plates 37 from the front of the side', () => {
    expect([hingeCount(716), hingeCount(1500), hingeCount(2300)]).toEqual([2, 3, 5]);
    const cups = on('door-1', 'cup');
    expect(cups.map((h) => [h.at.x, h.at.y, h.d, h.face])).toEqual([
      [24.5, 102, 35, '-z'],
      [24.5, 618, 35, '-z'],
    ]);
    const plates = on('side-left', 'plate');
    expect(plates).toHaveLength(4);
    expect(plates[0]).toMatchObject({ face: '+x', d: 5 });
    expect(plates[0]!.at.z).toBe(560 - 37);
  });

  it('moves a hinge off a shelf standing where it would go', () => {
    // The lower hinge would be at 102.
    const boards = cabinet.map((b) =>
      b.role === 'shelf' ? { ...b, position: { ...b.position, y: 95 } } : b,
    );
    const drilled = drill(boards, 600, 'confirmat');
    const cups = drilled.holes.filter((h) => h.kind === 'cup').map((h) => h.at.y);
    expect(cups[0]! <= 95 - 25 || cups[0]! >= 95 + 18 + 25).toBe(true);
    expect(cups[1]).toBe(618);
    expect(drilled.clashes).toEqual([]);
  });

  it('puts hinges at the heights set by hand, and plates beside them', () => {
    const door = cabinet.find((b) => b.role === 'door')!;
    const boards = cabinet.map((b) => (b === door ? { ...b, hingeAt: [300, 100, 500] } : b));
    const drilled = drill(boards, 600, 'confirmat');
    const cups = drilled.holes.filter((h) => h.kind === 'cup').map((h) => h.at.y - door.position.y);
    // Three hinges, whatever the chart says, in order and where asked.
    expect(cups).toEqual([100, 300, 500]);
    const plates = drilled.holes.filter((h) => h.kind === 'plate').map((h) => h.at.y);
    expect(plates).toHaveLength(6);
    expect(drilled.clashes).toEqual([]);
  });

  it('keeps a hinge height set by hand, and reports it when a shelf is in the way', () => {
    const door = cabinet.find((b) => b.role === 'door')!;
    const shelf = cabinet.find((b) => b.role === 'shelf')!;
    const at = shelf.position.y + 5 - door.position.y;
    const boards = cabinet.map((b) => (b === door ? { ...b, hingeAt: [at, door.size.y - 100] } : b));
    const drilled = drill(boards, 600, 'confirmat');
    expect(drilled.holes.find((h) => h.kind === 'cup')!.at.y).toBeCloseTo(door.position.y + at);
    expect(drilled.clashes).toContain(door.id);
  });

  it('keeps hinges clear of the runners of drawers behind the door', () => {
    const open = newOpenCabinet('o');
    const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
    let n = 0;
    const filled = addDrawers(open.params, open.boards, field, 3, () => `n${++n}`, 'merivobox-M', true);
    const door = cabinet.find((b) => b.role === 'door')!;
    const drilled = drill([...buildCustom(open.params, filled).boards, door], 600, 'confirmat');
    const side = (kind: string) =>
      drilled.holes.filter((h) => h.board === 'side-left' && h.kind === kind).map((h) => h.at.y);
    expect(side('runner').length).toBeGreaterThan(0);
    expect(side('plate')).toHaveLength(4);
    for (const plate of side('plate'))
      for (const runner of side('runner')) expect(Math.abs(plate - runner)).toBeGreaterThanOrEqual(24);
    expect(drilled.clashes).toEqual([]);
  });

  it('marks runners and drills MERIVOBOX fronts and backs', () => {
    const open = newOpenCabinet('o');
    const boards = buildCustom(open.params, open.boards).boards;
    const field = compartmentAt(open.params, boards, 300, 300)!;
    let n = 0;
    const filled = addDrawers(open.params, open.boards, field, 2, () => `n${++n}`, 'merivobox-M');
    const drilled = drill(buildCustom(open.params, filled).boards, 600, 'confirmat');
    expect(drilled.marks).toEqual([]);
    // Two drawers, two sides, four screws: 54 above the floor of each space.
    const runners = drilled.holes.filter((h) => h.kind === 'runner');
    expect(runners).toHaveLength(16);
    expect(runners[0]).toMatchObject({ d: 5, depth: 12, face: '+x' });
    const front = 560;
    expect([...new Set(runners.map((h) => front - h.at.z))].sort((a, b) => a - b)).toEqual([
      37, 69, 261, 293,
    ]);
    const built = buildCustom(open.params, filled).boards;
    const bases = built.filter((b) => b.role === 'drawerBottom').map((b) => b.position.y);
    expect([...new Set(runners.map((h) => h.at.y))].sort((a, b) => a - b)).toEqual(
      bases.map((y) => y - 20 + 54).sort((a, b) => a - b),
    );
    const fronts = drilled.holes.filter((h) => h.kind === 'frontFix');
    expect(fronts).toHaveLength(8);
    // 20.5 in from the inner faces of the cabinet.
    expect([...new Set(fronts.map((h) => h.at.x))].sort((a, b) => a - b)).toEqual([38.5, 561.5]);
    expect(drilled.holes.filter((h) => h.kind === 'backFix')).toHaveLength(8);
  });

  it('only marks the line of a board drawer runner', () => {
    const open = newOpenCabinet('o');
    const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
    let n = 0;
    const filled = addDrawers(open.params, open.boards, field, 2, () => `m${++n}`);
    const drilled = drill(buildCustom(open.params, filled).boards, 600, 'confirmat');
    expect(drilled.marks).toHaveLength(4);
    expect(drilled.holes.filter((h) => h.kind === 'runner')).toEqual([]);
  });

  it('numbers elements, telling apart boards drilled differently', () => {
    const list = elements(cabinet, found(), namesFor('en', ''));
    expect(list.map((e) => e.number)).toEqual(list.map((_, i) => i + 1));
    // The hinged side carries plates, the other does not.
    expect(list.filter((e) => e.name === 'Side')).toHaveLength(2);
    const side = list.find((e) => e.name === 'Side')!;
    expect([side.length, side.width]).toEqual([720, 557]);
    for (const element of list)
      for (const hole of element.holes) {
        expect(hole.x).toBeGreaterThanOrEqual(0);
        expect(hole.x).toBeLessThanOrEqual(element.length);
        expect(hole.y).toBeGreaterThanOrEqual(0);
        expect(hole.y).toBeLessThanOrEqual(element.width);
      }
  });
});

describe('a part stood on end', () => {
  const lying = {
    length: 2000,
    width: 600,
    banded: ['top'],
    holes: [
      { where: 'face', x: 100, y: 50, d: 5, depth: 12, kind: 'pin' },
      { where: 'left', x: 0, y: 300, d: 5, depth: 40, kind: 'pilot' },
    ],
    marks: [{ at: 200, fromFront: [37], vertical: false }],
    milled: { x: 0, y: 400, length: 2000, width: 200, pitch: 30, pattern: 'ribbed', along: true, seen: true },
  } as unknown as Element;

  it('measures everything from the new lower left corner', () => {
    const stood = upright(lying);
    expect(stood.holes[0]).toMatchObject({ x: 550, y: 100, where: 'face' });
    expect(stood.holes[1]).toMatchObject({ x: 300, y: 0, where: 'bottom' });
    expect(stood.banded).toEqual(['left']);
    expect(stood.marks[0]).toMatchObject({ at: 400, vertical: true });
    expect(stood.milled).toMatchObject({ x: 0, y: 0, length: 200, width: 2000, along: false, fromFar: true });
  });

  it('turns the other way a part measured from its top, to keep the top up', () => {
    const stood = upright({ ...lying, fromTop: true });
    expect(stood.holes[0]).toMatchObject({ x: 50, y: 1900 });
    expect(stood.holes[1]).toMatchObject({ x: 300, y: 2000, where: 'top' });
    expect(stood.banded).toEqual(['right']);
    expect(stood.milled).toMatchObject({ x: 400, y: 0, length: 200, width: 2000 });
  });

  it('leaves a part that is not longer than wide', () => {
    const square = { ...lying, length: 500 };
    expect(upright(square)).toBe(square);
  });
});
