import { describe, expect, it } from 'vitest';
import { classify } from './classify';
import { calculate } from './job';
import { FACTORY_SETTINGS } from './settings';

describe('a long narrow part banded only on its ends', () => {
  const plinth = (width: number, length: number, edges: string[]) => ({
    name: 'p', material: 'm', thickness: 18, length, width, quantity: 1,
    edges: Object.fromEntries(edges.map((e) => [e, { label: null, thickness: null }])),
  });
  const candidate = (part: ReturnType<typeof plinth>) =>
    classify([part], FACTORY_SETTINGS, {}).candidates[0]!;

  it('lies along a strip of its own width, its ends banded once cut', () => {
    const made = candidate(plinth(100, 1630, ['top', 'bottom']));
    expect(made).toMatchObject({ pieceLength: 1630, boardWidth: 100, crossCut: false });
    expect(made.edgeL1).toBeUndefined();
    expect(Object.keys(made.after!)).toEqual(['top', 'bottom']);
  });

  it('keeps the marks of those ends through to the strip', () => {
    const settings = { ...FACTORY_SETTINGS, algorithm: 'optimized' as const };
    const { strips } = calculate([plinth(100, 1630, ['top'])], settings, {}, {});
    expect(strips).toHaveLength(1);
    expect(strips[0]!.stripWidth).toBe(100);
    expect(Object.keys(strips[0]!.pieces[0]!.after!)).toEqual(['top']);
  });

  it('is turned for its banding as before when it is wide', () => {
    expect(candidate(plinth(300, 1630, ['top']))).toMatchObject({ pieceLength: 300, boardWidth: 1630 });
  });
});
