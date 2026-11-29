import { describe, expect, it } from 'vitest';
import { suggestGrainLock } from './parse';
import { keepsGrain } from '../design/core/finish';

describe('keeping the grain', () => {
  it('holds for wood and wooden boards, whatever colour they are', () => {
    for (const name of ['Dąb sonoma', 'Dąb szary', 'Płyta stolarska biała', 'Fornir orzech', 'Oak white', 'Sklejka brzozowa'])
      expect([name, suggestGrainLock(name)]).toEqual([name, true]);
  });

  it('does not for plain colours', () => {
    for (const name of ['Biała', 'Płyta wiórowa laminowana Kaszmir biały', 'Grafit czarny', 'White'])
      expect([name, suggestGrainLock(name)]).toEqual([name, false]);
  });

  it('follows the kind of board in a design', () => {
    expect(keepsGrain({ kind: 'blockboard', decor: 'Biały' })).toBe(true);
    expect(keepsGrain({ kind: 'chipboard', decor: 'Dąb' })).toBe(true);
    expect(keepsGrain({ kind: 'chipboard', decor: 'Biały' })).toBe(false);
    expect(keepsGrain({ kind: 'mdf', decor: 'Kaszmir' })).toBe(false);
  });
});
