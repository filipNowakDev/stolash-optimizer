// What new boxes and compositions start with, for the whole workspace.
import { useState } from 'react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
import { t, type Locale } from '../../i18n';
import { BACK_STYLES, type BackStyle } from '../core/back';
import { BASES, type Base } from '../core/cabinet';
import { FACTORY_DEFAULTS, type Defaults } from '../core/defaults';
import { JOINTS, type Joint } from '../core/drilling';
import { GAP_FIELDS } from '../core/gaps';
import { PLINTH_SIDES, type Plinth } from '../core/plinth';
import { FinishSettings } from './FinishSettings';
import { HandleFields } from './HandleFields';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults: Defaults;
  onChange: (defaults: Defaults) => void;
}

export function DefaultsDialog({ locale, open, onOpenChange, defaults, onChange }: Props) {
  /** Counts restorations, so that fields forget what was typed in them. */
  const [restored, setRestored] = useState(0);
  const change = (part: Partial<Defaults>) => onChange({ ...defaults, ...part });
  const plinth = (part: Partial<Plinth>) => change({ plinth: { ...defaults.plinth, ...part } });
  const number = (label: string, value: number, valid: boolean | ((n: number) => boolean), set: (n: number) => void) => (
    <NumberInput
      locale={locale}
      label={label}
      value={value}
      onChange={(n) => (typeof valid === 'function' ? valid(n) : valid) && set(n)}
    />
  );
  const positive = (n: number) => n > 0;
  const gap = (n: number) => n >= 0 && n <= 50;
  const heading = (id: 'boards' | 'gaps' | 'plinth' | 'handles' | 'composition' | 'drawings') => (
    <h3 className="col-span-full text-sm font-semibold">{t(locale, `defaults.${id}`)}</h3>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(40rem,calc(100vw-2rem))]">
        <DialogTitle>{t(locale, 'defaults.title')}</DialogTitle>
        <DialogDescription>{t(locale, 'defaults.hint')}</DialogDescription>

        <div key={restored} className="flex flex-col gap-5">
          <section className="grid grid-cols-2 items-end gap-3">
            {heading('boards')}
            {number(t(locale, 'design.Tb'), defaults.Tb, positive, (Tb) => change({ Tb }))}
            <label className="field">
              {t(locale, 'design.back')}
              <select
                className="input w-full"
                value={defaults.back}
                onChange={(event) => change({ back: event.target.value as BackStyle })}
              >
                {BACK_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {t(locale, `design.back.${style}`)}
                  </option>
                ))}
              </select>
            </label>
            <div className="col-span-full">
              <FinishSettings
                locale={locale}
                finish={defaults.finish}
                thickness={{ body: defaults.T, front: defaults.Tf, drawer: defaults.Td || defaults.T }}
                drawers
                onThickness={(slot, value) =>
                  change({ [{ body: 'T', front: 'Tf', drawer: 'Td' }[slot]]: value })
                }
                onChange={(finish, resize) =>
                  change({
                    finish,
                    ...(resize && { [{ body: 'T', front: 'Tf', drawer: 'Td' }[resize.slot]]: resize.value }),
                  })
                }
              />
            </div>
          </section>

          <section className="grid grid-cols-2 items-end gap-3">
            {heading('gaps')}
            {GAP_FIELDS.map((field) => (
              <div key={field}>
                {number(t(locale, `gap.${field}`), defaults[field], gap, (n) => change({ [field]: n }))}
              </div>
            ))}
            <div>
              {number(t(locale, 'gap.innerSetback'), defaults.innerSetback, (n) => n >= 0 && n <= 100, (innerSetback) =>
                change({ innerSetback }),
              )}
            </div>
          </section>

          <section className="grid grid-cols-2 items-end gap-3">
            {heading('plinth')}
            <label className="check col-span-full">
              <input
                type="checkbox"
                checked={defaults.onLegs}
                onChange={(event) => change({ onLegs: event.target.checked })}
              />
              {t(locale, 'defaults.onLegs')}
            </label>
            <label className="field col-span-full">
              {t(locale, 'design.base')}
              <select
                className="input w-full"
                value={defaults.base}
                onChange={(event) => change({ base: event.target.value as Base })}
              >
                {BASES.map((base) => (
                  <option key={base} value={base}>
                    {t(locale, `design.base.${base}`)}
                  </option>
                ))}
              </select>
            </label>
            {number(t(locale, 'design.legs'), defaults.legs, positive, (legs) => change({ legs }))}
            {number(t(locale, 'design.plinthSetback'), defaults.plinthSetback, (n) => n >= 0, (plinthSetback) =>
              change({ plinthSetback }),
            )}
          </section>

          <section className="grid grid-cols-2 items-start gap-3">
            {heading('handles')}
            {(['door', 'drawer'] as const).map((slot) => (
              <fieldset key={slot} className="flex flex-col gap-1">
                <legend className="mb-1 text-sm font-semibold">{t(locale, `handle.${slot}`)}</legend>
                <HandleFields
                  locale={locale}
                  name={t(locale, `handle.${slot}`)}
                  value={defaults.handles?.[slot]}
                  unset={t(locale, 'handle.type.none')}
                  drawer={slot === 'drawer'}
                  onChange={(handle) => {
                    const handles = { ...defaults.handles, [slot]: handle };
                    change({ handles: handles.door || handles.drawer ? handles : undefined });
                  }}
                />
              </fieldset>
            ))}
          </section>

          <section className="grid grid-cols-2 items-end gap-3">
            {heading('composition')}
            <div className="col-span-full flex flex-wrap gap-3">
              {PLINTH_SIDES.map((side) => (
                <label key={side} className="check">
                  <input
                    type="checkbox"
                    checked={defaults.plinth.sides.includes(side)}
                    onChange={(event) =>
                      plinth({
                        sides: PLINTH_SIDES.filter((s) =>
                          s === side ? event.target.checked : defaults.plinth.sides.includes(s),
                        ),
                      })
                    }
                  />
                  {t(locale, `plinth.side.${side}`)}
                </label>
              ))}
            </div>
            {number(t(locale, 'plinth.setback'), defaults.plinth.setback, (n) => n >= 0, (setback) =>
              plinth({ setback }),
            )}
            {number(t(locale, 'plinth.maxLength'), defaults.plinth.maxLength, positive, (maxLength) =>
              plinth({ maxLength }),
            )}
          </section>

          <section className="grid grid-cols-2 items-end gap-3">
            {heading('drawings')}
            <label className="field col-span-full">
              {t(locale, 'drawings.joint')}
              <select
                className="input w-full"
                value={defaults.joint}
                onChange={(event) => change({ joint: event.target.value as Joint })}
              >
                {JOINTS.map((joint) => (
                  <option key={joint} value={joint}>
                    {t(locale, `drawings.joint.${joint}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="check col-span-full">
              <input
                type="checkbox"
                checked={defaults.grid}
                onChange={(event) => change({ grid: event.target.checked })}
              />
              {t(locale, 'drawings.grid')}
            </label>
            <label className="check col-span-full">
              <input
                type="checkbox"
                checked={defaults.pinAdjust}
                onChange={(event) => change({ pinAdjust: event.target.checked })}
              />
              {t(locale, 'drawings.adjust')}
            </label>
          </section>
        </div>

        <div className="flex justify-between gap-3">
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (!window.confirm(t(locale, 'defaults.confirm'))) return;
              onChange({ ...FACTORY_DEFAULTS });
              setRestored(restored + 1);
            }}
          >
            {t(locale, 'defaults.factory')}
          </button>
          <DialogClose asChild>
            <button type="button" className="btn btn-primary">
              {t(locale, 'defaults.close')}
            </button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
