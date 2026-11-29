// Whether a box has a plinth under it, how high, and what the sides do there.
import { t, type Locale } from '../../i18n';
import { BASES, DEFAULT_LEGS, type Base } from '../core/cabinet';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  legs: number;
  base: Base;
  onChange: (change: { legs: number; base: Base }) => void;
}

export function LegsField({ locale, legs, base, onChange }: Props) {
  return (
    <div className="col-span-full flex flex-col gap-2">
      <label className="check">
        <input
          type="checkbox"
          checked={legs > 0}
          onChange={(event) => onChange({ legs: event.target.checked ? DEFAULT_LEGS : 0, base })}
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
              onChange={(event) => onChange({ legs, base: event.target.value as Base })}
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
            onChange={(value) => value > 0 && onChange({ legs: value, base })}
          />
          <p className="muted">{t(locale, 'design.legsHint')}</p>
        </>
      )}
    </div>
  );
}
