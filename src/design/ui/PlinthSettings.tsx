// Which sides of the composition get a plinth over the legs.
import { t, type Locale } from '../../i18n';
import type { Composition, ResolvedBox } from '../core/composition';
import { NO_PLINTH, onLegs, PLINTH_SIDES, type Plinth } from '../core/plinth';
import { NumberInput } from './NumberInput';
import { SurfaceFields } from './SurfaceFields';

interface Props {
  locale: Locale;
  composition: Composition;
  resolved: ResolvedBox[];
  onChange: (composition: Composition) => void;
}

export function PlinthSettings({ locale, composition, resolved, onChange }: Props) {
  const plinth = composition.plinth ?? NO_PLINTH;
  const change = (next: Partial<Plinth>) =>
    onChange({ ...composition, plinth: { ...plinth, ...next } });

  return (
    <section className="card" aria-label={t(locale, 'plinth.title')}>
      <h2 className="font-semibold">{t(locale, 'plinth.title')}</h2>
      <p className="muted">
        {t(locale, onLegs(resolved).length > 0 ? 'plinth.hint' : 'plinth.noLegs')}
      </p>
      <div className="flex flex-wrap gap-3">
        {PLINTH_SIDES.map((side) => (
          <label key={side} className="check">
            <input
              type="checkbox"
              checked={plinth.sides.includes(side)}
              onChange={(event) =>
                change({
                  sides: PLINTH_SIDES.filter((s) =>
                    s === side ? event.target.checked : plinth.sides.includes(s),
                  ),
                })
              }
            />
            {t(locale, `plinth.side.${side}`)}
          </label>
        ))}
      </div>
      {plinth.sides.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t(locale, 'plinth.material')}</h3>
          <SurfaceFields
            locale={locale}
            name={t(locale, 'plinth.title')}
            value={plinth.surface}
            unset={t(locale, 'panels.asFronts')}
            onChange={(surface) => {
              const { surface: _, ...plain } = plinth;
              onChange({ ...composition, plinth: surface ? { ...plain, surface } : plain });
            }}
          />
        </div>
      )}
      {plinth.sides.length > 0 && (
        <div className="grid grid-cols-2 items-end gap-3">
          <NumberInput
            locale={locale}
            label={t(locale, 'plinth.setback')}
            value={plinth.setback}
            onChange={(setback) => change({ setback })}
          />
          <NumberInput
            locale={locale}
            label={t(locale, 'plinth.maxLength')}
            value={plinth.maxLength}
            onChange={(maxLength) => change({ maxLength })}
          />
        </div>
      )}
    </section>
  );
}
