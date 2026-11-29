import { describe, expect, it } from 'vitest';
import { classify } from './classify';
import { calculate } from './job';
import { FACTORY_SETTINGS } from './settings';

describe('a long narrow part banded only on its ends', () => {
  const plinth = (width: number, length: number, edges: string[]) => ({
    name: 'p', material: 'm', thickness: 18, length, width, quantity: 1,
    edges: Object.fromEntries(edges.map((e) => [e, { label: null, thickness: null }])),
  });

  it('comes cut and banded, on a board with the rest and on no strip', () => {
    const settings = { ...FACTORY_SETTINGS, algorithm: 'optimized' as const };
    const result = calculate([plinth(100, 1630, ['top', 'bottom'])], settings, {}, {});
    expect(result.exceptions.map((e) => e.reason)).toEqual(['narrowEnds']);
    expect(result.strips).toEqual([]);
    expect(result.boards[0]!.blanks[0]!.whole).toBeTruthy();
  });

  it('is turned for its banding as before when it is wide', () => {
    const { candidates } = classify([plinth(300, 1630, ['top'])], FACTORY_SETTINGS, {});
    expect(candidates[0]).toMatchObject({ pieceLength: 300, boardWidth: 1630 });
  });
});
