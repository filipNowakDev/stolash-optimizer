import { describe, expect, it } from 'vitest';
import { mergeRows, type HardwareRow } from './hardware';

const row = (group: HardwareRow['group'], name: string, quantity = 1): HardwareRow => ({
  group,
  name,
  quantity,
});

describe('the hardware list', () => {
  it('keeps each kind together, sums alike rows and counts numbers in names', () => {
    const rows = mergeRows([
      row('fixings', 'dowel', 4),
      row('handles', 'handle, 1000 mm'),
      row('drawers', 'runners'),
      row('hinges', 'hinge', 2),
      row('handles', 'handle, 128 mm'),
      row('hinges', 'hinge', 3),
      row('legs', 'leg', 4),
    ]);
    expect(rows.map((r) => `${r.name}: ${r.quantity}`)).toEqual([
      'runners: 1',
      'hinge: 5',
      'handle, 128 mm: 1',
      'handle, 1000 mm: 1',
      'leg: 4',
      'dowel: 4',
    ]);
  });
});
