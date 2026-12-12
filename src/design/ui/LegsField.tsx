// Whether a box has a plinth under it, how high, and what the sides do there.
import { t, type Locale } from '../../i18n';
import { BASES, setbackFor, type Base } from '../core/cabinet';
import { useDefaults } from './defaultsContext';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  legs: number;
  base: Base;
  setback: number;
  onChange: (change: { legs?: number; base?: Base; plinthSetback?: number }) => void;
}

export function LegsField({ locale, legs, base, setback, onChange }: Props) {
  const usual = useDefaults().legs;
  return (
    <div className="col-span-full flex flex-col gap-2">
      <label className="check">
        <input
          type="checkbox"
          checked={legs > 0}
          onChange={(event) => onChange({ legs: event.target.checked ? usual : 0 })}
        />
        {t(locale, 'design.onLegs')}
      </label>
      {legs > 0 && (
        <>
          <label className="field">
            {t(locale, 'design.base')}
            <select
              className="input w-full"
              value={base}
              onChange={(event) => {
                const next = event.target.value as Base;
                onChange({ base: next, plinthSetback: setbackFor(next, setback) });
              }}
            >
              {BASES.map((value) => (
                <option key={value} value={value}>
                  {t(locale, `design.base.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <NumberInput
            locale={locale}
            label={t(locale, 'design.legs')}
            value={legs}
            // Emptied on the way to another number, the legs stay as they were.
            onChange={(value) => value > 0 && onChange({ legs: value })}
          />
          <NumberInput
            locale={locale}
            label={t(locale, 'design.plinthSetback')}
            value={setback}
            onChange={(plinthSetback) => onChange({ plinthSetback })}
          />
          <p className="muted">{t(locale, 'design.legsHint')}</p>
        </>
      )}
    </div>
  );
}
