// Which part of a front is milled, and how closely.
import { t, type Locale } from '../../i18n';
import { MILL_SIDES, PANEL_THICKNESS, type Milling, type MillSide } from '../core/finish';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  /** The board cannot be cut into: only a glued-on panel will do. */
  appliedOnly?: boolean;
  /** Put before each field's name. */
  prefix: string;
  value: Omit<Milling, 'pattern'> & { pattern: Milling['pattern'] };
  onChange: (change: Partial<Milling>) => void;
}

export function MillingFields({ locale, prefix, value, onChange, appliedOnly }: Props) {
  const applied = appliedOnly || !!value.applied;
  return (
    <div className="flex flex-col gap-2">
      <label className="check">
        <input
          type="checkbox"
          checked={applied}
          disabled={appliedOnly}
          onChange={(event) => onChange({ applied: event.target.checked })}
        />
        {t(locale, 'finish.applied')}
      </label>
      {applied && (
        <NumberInput
          locale={locale}
          label={t(locale, 'finish.panelThickness')}
          value={value.panel ?? PANEL_THICKNESS}
          onChange={(panel) => panel > 0 && onChange({ panel })}
        />
      )}
      <label className="field">
        {t(locale, 'finish.area')}
        <select
          className="input w-full"
          aria-label={`${prefix}: ${t(locale, 'finish.area')}`}
          value={value.side}
          onChange={(event) => onChange({ side: event.target.value as MillSide })}
        >
          {MILL_SIDES.map((side) => (
            <option key={side} value={side}>
              {t(locale, `finish.side.${side}`)}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 items-end gap-2">
        {value.side !== 'all' && (
          <NumberInput
            locale={locale}
            label={t(locale, 'finish.share')}
            value={Math.round(value.share * 100)}
            onChange={(percent) =>
              percent > 0 && percent <= 100 && onChange({ share: percent / 100 })
            }
          />
        )}
        {value.pattern !== 'frame' && (
          <NumberInput
            locale={locale}
            label={t(locale, 'finish.pitch')}
            value={value.pitch}
            onChange={(pitch) => pitch > 0 && onChange({ pitch })}
          />
        )}
      </div>
    </div>
  );
}
