// docs/PRD-designer.md section 10.
import { describe, expect, it } from 'vitest';
import { calculate } from '../../core/job';
import { FACTORY_SETTINGS } from '../../core/settings';
import { buildCabinet, CHOICES, FACTORY_CABINET, validateCabinet, type Board, type CarcassParams } from './cabinet';
import { grainLocks, toParts, type Names } from './toParts';

const names: Names = {
  roles: { side: 'side', top: 'top', bottom: 'bottom', rail: 'rail', shelf: 'shelf', back: 'back', door: 'door', panel: 'panel', blind: 'blind', drawerFront: 'drawerFront', drawerSide: 'drawerSide', drawerEnd: 'drawerEnd', drawerBottom: 'drawerBottom', drawerBack: 'drawerBack', leg: 'leg', plinth: 'plinth', handle: 'handle', endPanel: 'endPanel' },
  materials: { carcass: 'carcass', front: 'front', back: 'hdf' },
};

const B: Partial<CarcassParams> = {
  W: 800,
  D: 320,
  back: 'groove',
  shelves: 2,
  doors: 2,
  doorMount: 'inset',
  doorGap: 2,
};

const cabinet = (change: Partial<CarcassParams> = {}) =>
  buildCabinet({ ...FACTORY_CABINET, ...change }).boards!;

const table = (change?: Partial<CarcassParams>) =>
  toParts(cabinet(change), names).map((p) => [
    p.name,
    p.quantity,
    p.length,
    p.width,
    p.thickness,
    Object.keys(p.edges).length,
  ]);

const overlap = (a: Board, b: Board) =>
  (['x', 'y', 'z'] as const).every(
    (k) => Math.min(a.position[k] + a.size[k], b.position[k] + b.size[k]) - Math.max(a.position[k], b.position[k]) > 1e-9,
  );

describe('carcass template', () => {
  it('A: base box with an overlay back', () => {
    expect(table()).toEqual([
      ['side', 2, 720, 557, 18, 1],
      ['bottom', 1, 564, 557, 18, 1],
      ['top', 1, 564, 557, 18, 1],
      ['shelf', 1, 562, 537, 18, 1],
      ['back', 1, 720, 600, 3, 0],
      ['door', 1, 716, 596, 18, 4],
    ]);
  });

  it('A: goes through the optimizer', () => {
    const result = calculate(
      toParts(cabinet(), names),
      { ...FACTORY_SETTINGS, algorithm: 'optimized' },
      grainLocks(names),
      {},
    );
    expect(result.strips.map((s) => [s.orderLength, s.stripWidth, s.thickness, s.pieces.length])).toEqual([
      [2760, 557, 18, 4],
      [2760, 537, 18, 1],
      [2760, 600, 3, 1],
    ]);
    expect(result.exceptions.map((e) => e.reason)).toEqual(['finishedPart']);
  });

  it('B: wall box with a grooved back and two inset doors', () => {
    expect(table(B)).toEqual([
      ['side', 2, 720, 320, 18, 1],
      ['bottom', 1, 764, 320, 18, 1],
      ['top', 1, 764, 320, 18, 1],
      ['shelf', 2, 762, 281, 18, 1],
      ['back', 1, 699, 779, 3, 0],
      ['door', 2, 680, 379, 18, 4],
    ]);
  });

  it('never overlaps boards, apart from a back in its grooves', () => {
    let variants: Partial<CarcassParams>[] = [{ shelves: 2, doors: 2 }];
    for (const [key, values] of Object.entries(CHOICES)) {
      variants = variants.flatMap((v) => values.map((value) => ({ ...v, [key]: value })));
    }
    for (const variant of variants) {
      const boards = cabinet(variant);
      boards.forEach((a, i) => {
        for (const b of boards.slice(i + 1)) {
          const inGroove =
            (variant.back === 'groove' || variant.back === 'rebate') &&
            [a, b].some((x) => x.role === 'back') &&
            [a, b].some((x) => ['side', 'top', 'bottom', 'rail'].includes(x.role));
          if (!inGroove) expect(overlap(a, b), `${a.id}/${b.id} ${JSON.stringify(variant)}`).toBe(false);
        }
      });
    }
  });

  it('says why a cabinet cannot be built', () => {
    const reasons = (change: Partial<CarcassParams>) =>
      validateCabinet({ ...FACTORY_CABINET, ...change }).map((e) => `${e.field}:${e.reason}`);
    expect(reasons({})).toEqual([]);
    expect(reasons({ W: 0 })).toEqual(['W:positive']);
    expect(reasons({ W: 30 })).toEqual(['W:noRoom']);
    expect(reasons({ doors: 3 })).toEqual(['doors:doors']);
    expect(reasons({ back: 'groove', grooveDepth: 18 })).toEqual(['grooveDepth:groove']);
    expect(reasons({ doorMount: 'inset', shelfSetback: 10 })).toEqual(['shelfSetback:setback']);
    expect(reasons({ shelves: 100 })).toEqual(['shelves:shelves']);
  });
});

describe('split into a lower and an upper body', () => {
  const variants: Partial<CarcassParams>[] = [
    { split: 400 },
    { split: 400, shelves: 1, doors: 2 },
    { split: 400, doorMount: 'inset', doors: 1 },
    { split: 500, legs: 100, base: 'legs' },
    { split: 500, legs: 100, base: 'sides' },
    { split: 400, joint: 'topBottomThrough' },
    { split: 400, topStyle: 'rails' },
    { split: 400, back: 'groove' },
    { split: 400, back: 'rebate' },
  ];

  it('cuts the sides and doubles the top', () => {
    const boards = cabinet({ split: 400 });
    const ids = boards.map((b) => b.id);
    expect(ids).toEqual(expect.arrayContaining(['side-left', 'side-left-upper', 'top-lower', 'bottom-upper', 'door-1', 'door-upper-1']));
    const get = (id: string) => boards.find((b) => b.id === id)!;
    expect(get('side-left').position.y + get('side-left').size.y).toBe(400);
    expect(get('side-left-upper').position.y).toBe(400);
    expect(get('top-lower').position.y).toBe(382);
    expect(get('bottom-upper').position.y).toBe(400);
  });

  it('cuts the back at the joint too', () => {
    for (const back of ['overlay', 'groove', 'rebate'] as const) {
      const boards = cabinet({ split: 400, back });
      const lower = boards.find((b) => b.id === 'back')!;
      const upper = boards.find((b) => b.id === 'back-upper')!;
      expect(upper.position.y).toBeGreaterThanOrEqual(lower.position.y + lower.size.y - 18);
      const whole = cabinet({ back });
      const full = whole.find((b) => b.id === 'back')!;
      expect(upper.position.y + upper.size.y).toBeCloseTo(full.position.y + full.size.y);
      expect(lower.position.y).toBeCloseTo(full.position.y);
    }
    expect(cabinet({ split: 400, back: 'none' }).some((b) => b.role === 'back')).toBe(false);
  });

  it('measures the joint from the floor, over legs too', () => {
    const boards = cabinet({ split: 500, legs: 100 });
    const joint = boards.find((b) => b.id === 'bottom-upper')!;
    expect(joint.position.y).toBe(400);
  });

  it('keeps boards from overlapping', () => {
    for (const change of variants) {
      const boards = cabinet(change).filter((b) => !b.hardware && b.role !== 'back' && b.role !== 'door');
      for (const [i, a] of boards.entries()) {
        for (const b of boards.slice(i + 1)) expect(overlap(a, b), `${change} ${a.id} ${b.id}`).toBe(false);
      }
    }
  });

  it('refuses a joint that leaves no room', () => {
    expect(validateCabinet({ ...FACTORY_CABINET, split: 30 }).map((e) => e.field)).toEqual(['split']);
    expect(validateCabinet({ ...FACTORY_CABINET, split: 400, blind: 'left' }).map((e) => e.reason)).toEqual(['split']);
  });
});
