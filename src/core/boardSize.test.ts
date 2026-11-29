import { describe, expect, it } from 'vitest';
import { calculate } from './job';
import { FACTORY_SETTINGS, materialSize } from './settings';

const settings = { ...FACTORY_SETTINGS, algorithm: 'optimized' as const };
const part = (material: string, length: number, width: number) => ({
  name: 'p', material, thickness: 18, length, width, quantity: 1, edges: {},
});

describe('the size boards come in', () => {
  it('is smaller for blockboard, unless set otherwise', () => {
    expect(materialSize(settings, 'Płyta stolarska fornirowana Dąb')).toEqual({ length: 2500, width: 1250 });
    expect(materialSize(settings, 'Biała')).toEqual({ length: 2760, width: 2030 });
    const own = { ...settings, boardSizes: { 'Płyta stolarska': { length: 2440, width: 1220 } } };
    expect(materialSize(own, 'Płyta stolarska')).toEqual({ length: 2440, width: 1220 });
  });

  it('orders strips no longer than that board and refuses what is longer', () => {
    const result = calculate(
      [part('Płyta stolarska', 1000, 600), part('Płyta stolarska', 2600, 300), part('Biała', 2600, 300)],
      settings,
      {},
      {},
    );
    const lengths = Object.fromEntries(result.strips.map((s) => [s.material, s.orderLength]));
    expect(lengths).toEqual({ 'Płyta stolarska': 2500, Biała: 2760 });
    expect(result.exceptions.map((e) => [e.part.material, e.reason])).toEqual([
      ['Płyta stolarska', 'longerThanBoard'],
    ]);
  });
});
