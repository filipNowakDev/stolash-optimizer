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
