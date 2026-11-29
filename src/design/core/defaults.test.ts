import { describe, expect, it } from 'vitest';
import { backOf } from './back';
import { buildBox, newBox, newCustomBox, newOpenCabinet } from './box';
import { completeDefaults, FACTORY_DEFAULTS, startBox, startComposition, type Defaults } from './defaults';
import { newWardrobe } from './wardrobe';

const names = { divider: 'Divider', plinth: 'Plinth' };
const own: Defaults = {
  ...FACTORY_DEFAULTS,
  T: 19,
  reveal: 4,
  onLegs: true,
  legs: 120,
  plinthSetback: 70,
  back: 'none',
  finish: { body: { kind: 'blockboard', decor: 'Oak', colour: '#c28f55', grain: true } },
  plinth: { sides: ['front'], setback: 30, maxLength: 2000 },
};

describe('defaults', () => {
  it('make the same boxes as before until changed', () => {
    const made = (kind: Parameters<typeof startBox>[0]) => startBox(kind, 'a', names, FACTORY_DEFAULTS);
    expect(made('cabinet')).toEqual(newBox('a'));
    expect(made('custom')).toEqual(newCustomBox('a'));
    expect(made('open')).toEqual(newOpenCabinet('a'));
    expect(made('wardrobe')).toEqual(newWardrobe('a', names));
    expect(startComposition('c', FACTORY_DEFAULTS).plinth).toBeUndefined();
  });

  it('go into every kind of new box, which still builds', () => {
    for (const kind of ['cabinet', 'corner', 'open', 'wardrobe'] as const) {
      const box = startBox(kind, 'a', names, own);
      expect(box.params).toMatchObject({ T: 19, reveal: 4, legs: 120, plinthSetback: 70 });
      expect(box.finish).toEqual(own.finish);
      expect(buildBox(box).errors).toEqual([]);
      expect(buildBox(box).boards!.some((b) => b.role === 'back')).toBe(false);
    }
    expect(startComposition('c', own).plinth).toEqual(own.plinth);
  });

  it('fit a wardrobe back the chosen way', () => {
    for (const back of ['rebate', 'groove'] as const) {
      const box = startBox('wardrobe', 'a', names, { ...FACTORY_DEFAULTS, back });
      expect(buildBox(box).errors).toEqual([]);
      expect(box.template === 'custom' && backOf(box.params, box.boards).style).toBe(back);
    }
  });

  it('fill in what stored ones lack', () => {
    expect(completeDefaults(null)).toEqual(FACTORY_DEFAULTS);
    expect(completeDefaults({ T: 25, plinth: { setback: 10 } })).toMatchObject({
      T: 25,
      Tf: 18,
      plinth: { sides: [], setback: 10, maxLength: 2750 },
    });
  });
});
