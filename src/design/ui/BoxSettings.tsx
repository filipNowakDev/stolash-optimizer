// What holds for a whole custom box: its size and board thicknesses.
import { useState } from 'react';
import { t, type Locale } from '../../i18n';
import type { CustomBox } from '../core/box';
import type { CustomError, CustomParams } from '../core/custom';
import { GAP_FIELDS, setGaps } from '../core/gaps';
import { setLegs } from '../core/legs';
import { canSplit, isSplit, setSplit } from '../core/splitBox';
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
  const [splitFits, setSplitFits] = useState(true);
  const fields = (keys: Exclude<keyof CustomParams, 'base' | 'split'>[]) =>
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
        onChange={({ legs = params.legs, base = params.base, plinthSetback = params.plinthSetback }) => {
          const legged = setLegs({ ...params, plinthSetback }, box.boards, legs, base);
          // The joint is measured from the floor, so it moves with the legs.
          const again = params.split ? setSplit(legged.params, legged.boards, params.split) : null;
          onChange({ ...box, ...(again ?? legged) });
        }}
      />
      {(canSplit(box.boards) || isSplit(box.boards)) && (
        <NumberInput
          key={`${box.id}:split`}
          locale={locale}
          label={t(locale, 'design.split')}
          value={params.split ?? 0}
          error={splitFits ? null : t(locale, 'design.invalid.split')}
          onChange={(value) => {
            const made = value >= 0 ? setSplit(params, box.boards, value) : null;
            setSplitFits(made !== null);
            if (made) onChange({ ...box, ...made });
          }}
        />
      )}
      {isSplit(box.boards) && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            const made = setSplit(params, box.boards, 0);
            setSplitFits(true);
            if (made) onChange({ ...box, ...made });
          }}
        >
          {t(locale, 'design.removeSplit')}
        </button>
      )}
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
