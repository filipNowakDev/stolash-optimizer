import { describe, expect, it } from 'vitest';
import { newBox } from '../core/box';
import { FACTORY_CABINET } from '../core/cabinet';
import { newComposition, resolve } from '../core/composition';
import { newPanel } from '../core/panels';
import { seenFromFront } from './Elevation';

describe('the front view of a composition', () => {
  const shelves = { ...newBox('a', { ...FACTORY_CABINET, W: 518, H: 2440, D: 230, legs: 100 }) };

  it('draws every box inside its own outline, turned or with panels', () => {
    for (const angle of [0, 90, 180, 270, 45])
      for (const panels of [undefined, { left: newPanel(18) }, { right: newPanel(18) }]) {
        const [placed] = resolve({
          ...newComposition('c'),
          boxes: [
            {
              id: 'a',
              box: { ...shelves, ...(panels && { panels }) },
              placement: { kind: 'free', position: { x: 700, y: 0, z: 50 } },
              links: {},
              ...(angle && { angle }),
            },
          ],
        });
        const { boards, position, origin, frame, size } = placed!;
        const seen = seenFromFront(boards, position, origin, frame);
        const from = Math.min(...seen.map((b) => b.x));
        const to = Math.max(...seen.map((b) => b.x + b.width));
        expect([angle, panels, from >= -0.01, to <= size.x + 0.01]).toEqual([angle, panels, true, true]);
      }
  });
});
