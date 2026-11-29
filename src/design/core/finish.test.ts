import { describe, expect, it } from 'vitest';
import { namesFor } from '../ui/names';
import { buildCabinet } from './cabinet';
import { newBox, newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';
import { addDrawers } from './drawers';
import { drill } from './drilling';
import { elements } from './elements';
import { milledArea, millingLines, paint, PLAIN_MILLING, type Finish } from './finish';
import { grainLocks, toParts } from './toParts';

const boards = buildCabinet(newBox('b').params).boards!;
const finish: Finish = {
  body: { kind: 'chipboard', decor: 'White', colour: '#f2f1ec', grain: false },
  front: { kind: 'mdf', decor: 'Sage', colour: '#9caf88', grain: false, pattern: 'frame' },
};
const names = namesFor('en', '', finish);
const part = (name: string) => toParts(boards, names).find((p) => p.name.startsWith(name))!;

describe('finish', () => {
  it('names the material by board and decor, and marks milled fronts', () => {
    expect(part('Side').material).toBe('Laminated chipboard White');
    expect(part('Door').material).toBe('MDF Sage');
    expect(part('Door').name).toBe('Door (milled frame)');
    expect(part('Side').name).toBe('Side');
    expect(grainLocks(names)['Laminated chipboard White']).toBe(false);
  });

  it('leaves lacquered MDF fronts unbanded', () => {
    expect(part('Door').edges).toEqual({});
    expect(Object.keys(part('Side').edges).length).toBeGreaterThan(0);
  });

  it('glues a panel onto chipboard, which cannot be cut into', () => {
    const chip = { front: { ...finish.front!, kind: 'chipboard' as const } };
    expect(paint(boards, chip).find((b) => b.role === 'door')!.milled!.applied).toBe(true);
  });

  it('colours the boards for the drawings, patterns on faces only', () => {
    const painted = paint(boards, finish);
    expect(painted.find((b) => b.role === 'side')!.colour).toBe('#f2f1ec');
    expect(painted.find((b) => b.role === 'back')!.colour).toBeUndefined();
    expect(painted.filter((b) => b.milled).map((b) => b.role)).toEqual(['door']);
  });

  it('changes nothing while undecided', () => {
    expect(paint(boards, undefined)).toBe(boards);
    expect(namesFor('en', '').materials.carcass).toBe('Carcass board');
  });
});

describe('milling part of a front', () => {
  const oak: Finish = {
    front: {
      kind: 'blockboardVeneer',
      decor: 'Natural oak',
      colour: '#c28f55',
      grain: true,
      pattern: 'ribbed',
      side: 'left',
      share: 0.5,
      pitch: 30,
    },
  };
  const door = () => paint(boards, oak).find((b) => b.role === 'door')!;

  it('names where it is, how wide and how closely', () => {
    const names = namesFor('en', '', oak);
    const found = toParts(boards, names).find((p) => p.name.startsWith('Door'))!;
    expect(found.name).toBe('Door (ribbed, left part 298 mm, every 30 mm)');
    expect(found.material).toBe('Veneered blockboard Natural oak');
    // Veneered boards are banded.
    expect(Object.keys(found.edges)).toHaveLength(4);
  });

  it('draws grooves on that part only, with the edge of the flat rest', () => {
    const area = milledArea(door(), door().milled!);
    expect([area.x0, area.x1]).toEqual([2, 300]);
    const lines = millingLines(door());
    expect(lines.every(([x0]) => x0 >= 2 && x0 <= 300)).toBe(true);
    expect(lines.at(-1)![0]).toBe(300);
    expect(lines).toHaveLength(11);
  });

  it('lets one front have its own, or none', () => {
    const own = boards.map((b) =>
      b.role === 'door'
        ? { ...b, milling: { pattern: 'lines' as const, side: 'top' as const, share: 0.25, pitch: 40 } }
        : b,
    );
    expect(paint(own, oak).find((b) => b.role === 'door')!.milled!.pattern).toBe('lines');
    expect(paint(own, undefined).find((b) => b.role === 'door')!.milled!.side).toBe('top');
    const none = boards.map((b) =>
      b.role === 'door' ? { ...b, milling: { ...PLAIN_MILLING, pattern: 'smooth' as const } } : b,
    );
    expect(paint(none, oak).some((b) => b.milled)).toBe(false);
  });

  it('puts the milled area on the element drawing', () => {
    const element = elements(paint(boards, oak), drill(boards, 600, 'confirmat'), namesFor('en', '', oak))
      .find((e) => e.name.startsWith('Door'))!;
    // The grain runs up the door: its width across the sheet is the door's width.
    expect(element.milled).toMatchObject({ length: 716, width: 298, pitch: 30, along: true });
  });
});

describe('glued-on milled panels', () => {
  const finish: Finish = {
    front: {
      kind: 'blockboardVeneer',
      decor: 'Natural oak',
      colour: '#c28f55',
      grain: true,
      pattern: 'ribbed',
      side: 'left',
      share: 0.5,
      pitch: 30,
      applied: true,
      panel: 10,
    },
  };
  const names = namesFor('en', '', finish);

  it('are parts of their own, the size of the area they cover', () => {
    const parts = toParts(boards, names);
    const door = parts.find((p) => p.name.startsWith('Door ('))!;
    expect(door.name).toBe('Door (glued-on panel, ribbed, left part 298 mm, every 30 mm)');
    expect([door.length, door.width]).toEqual([716, 596]);
    const panel = parts.find((p) => p.name.startsWith('Door: panel'))!;
    expect([panel.length, panel.width, panel.thickness, panel.quantity]).toEqual([716, 298, 10, 1]);
    expect(panel.material).toBe('Milled panel Natural oak');
    expect(grainLocks(names)['Milled panel Natural oak']).toBe(true);
  });

  it('are numbered on the drawings, without holes', () => {
    const list = elements(paint(boards, finish), drill(boards, 600, 'confirmat'), names);
    const panel = list.find((e) => e.name.startsWith('Door: panel'))!;
    expect(panel).toMatchObject({ length: 716, width: 298, thickness: 10, holes: [] });
    expect(list.map((e) => e.number)).toEqual(list.map((_, i) => i + 1));
  });
});

describe('drawer material and thickness', () => {
  const open = newOpenCabinet('o');
  const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
  let n = 0;
  const filled = (type: string) =>
    addDrawers(open.params, open.boards, field, 2, () => `d${++n}`, type);
  const finish: Finish = {
    body: { kind: 'chipboard', decor: 'White', colour: '#ffffff', grain: false },
    drawer: { kind: 'plywood', decor: 'Birch', colour: '#e6d3ac', grain: true },
  };
  const names = namesFor('en', '', finish);
  const parts = (type: string, Td: number) =>
    toParts(buildCustom({ ...open.params, Td }, filled(type)).boards, names);

  it('is what the drawer boards are listed in, at their own thickness', () => {
    const walls = parts('board', 12).filter((p) => p.material === 'Plywood Birch');
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((p) => p.thickness === 12)).toBe(true);
    // The carcass keeps its own.
    expect(parts('board', 12).find((p) => p.name === 'Side')).toMatchObject({
      material: 'Laminated chipboard White',
      thickness: 18,
    });
    expect(grainLocks(names)['Plywood Birch']).toBe(true);
  });

  it('keeps bought drawers at 16 whatever is typed', () => {
    const wooden = parts('merivobox-M', 12).filter((p) => p.material === 'Plywood Birch');
    expect(wooden.length).toBeGreaterThan(0);
    expect(wooden.every((p) => p.thickness === 16)).toBe(true);
  });

  it('follows the body while nothing is chosen', () => {
    const plain = toParts(buildCustom(open.params, filled('board')).boards, namesFor('en', ''));
    expect(plain.find((p) => p.name === 'Drawer side')).toMatchObject({
      material: 'Carcass board',
      thickness: 18,
    });
  });
});

describe('a milled part given in millimetres', () => {
  const front = {
    position: { x: 0, y: 0, z: 0 },
    size: { x: 300, y: 700, z: 19 },
  } as Parameters<typeof milledArea>[0];
  const milling = { ...PLAIN_MILLING, extent: 120 };

  it('keeps that size from the chosen edge, whatever the share says', () => {
    expect(milledArea(front, { ...milling, side: 'right' })).toMatchObject({ x0: 180, x1: 300 });
    expect(milledArea(front, { ...milling, side: 'bottom' })).toMatchObject({ y0: 0, y1: 120 });
  });

  it('stops at the edge of a smaller front, and leaves a whole front whole', () => {
    expect(milledArea(front, { ...milling, side: 'left', extent: 900 })).toMatchObject({ x1: 300 });
    expect(milledArea(front, { ...milling, side: 'all' })).toMatchObject({ x0: 0, x1: 300 });
  });
});
