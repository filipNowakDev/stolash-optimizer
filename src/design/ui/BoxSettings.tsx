// What holds for a whole custom box: its size and board thicknesses.
import { t, type Locale } from '../../i18n';
import type { CustomBox } from '../core/box';
import type { CustomError, CustomParams } from '../core/custom';
import { GAP_FIELDS, setGaps } from '../core/gaps';
import { setLegs } from '../core/legs';
import { LegsField } from './LegsField';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  box: CustomBox;
  errors: CustomError[];
  onChange: (box: CustomBox) => void;
}

export function BoxSettings({ locale, box, errors, onChange }: Props) {
  const { params } = box;
  const fields = (keys: Exclude<keyof CustomParams, 'base'>[]) =>
    keys.map((field) => (
      <NumberInput
        key={`${box.id}:${field}`}
        locale={locale}
        label={t(locale, `design.${field}`)}
        value={params[field]}
        error={errors.some((e) => e.field === field) ? t(locale, 'design.invalid.positive') : null}
        onChange={(value) => onChange({ ...box, params: { ...params, [field]: value } })}
      />
    ));
  return (
    <>
      <fieldset className="grid grid-cols-3 items-end gap-3">
        <legend className="sr-only">{t(locale, 'panel.size')}</legend>
        {fields(['W', 'H', 'D'])}
      </fieldset>
      <LegsField
        key={`${box.id}:legs`}
        locale={locale}
        legs={params.legs}
        base={params.base}
        setback={params.plinthSetback}
        onChange={({ legs = params.legs, base = params.base, plinthSetback = params.plinthSetback }) =>
          onChange({ ...box, ...setLegs({ ...params, plinthSetback }, box.boards, legs, base) })
        }
      />
      <details open={errors.some((e) => e.field?.startsWith('T'))}>
        <summary className="muted cursor-pointer">
          {t(locale, 'panel.thickness')}: {params.T} / {params.Tf} / {params.Tb}
        </summary>
        <div className="mt-2 grid grid-cols-3 items-end gap-3">{fields(['T', 'Tf', 'Tb'])}</div>
      </details>
      <details>
        <summary className="muted cursor-pointer">
          {t(locale, 'panel.gaps')}: {params.reveal} / {params.doorGap}
        </summary>
        <div className="mt-2 grid grid-cols-2 items-end gap-3">
          {GAP_FIELDS.map((field) => (
            <NumberInput
              key={`${box.id}:${field}`}
              locale={locale}
              label={t(locale, `gap.${field}`)}
              value={params[field]}
              // Fronts and shelves already there move with it.
              onChange={(value) =>
                onChange({ ...box, ...setGaps(params, box.boards, field, value) })
              }
            />
          ))}
          <NumberInput
            key={`${box.id}:innerSetback`}
            locale={locale}
            label={t(locale, 'gap.innerSetback')}
            value={params.innerSetback}
            onChange={(value) =>
              value >= 0 && value <= 100 && onChange({ ...box, params: { ...params, innerSetback: value } })
            }
          />
        </div>
      </details>
    </>
  );
}
