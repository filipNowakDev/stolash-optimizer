// How the back of a custom box is fitted: a setting of the whole box.
import { t, type Locale } from '../../i18n';
import { BACK_STYLES, backOf, setBack, takesBack, validBack, type BackSpec, type BackStyle } from '../core/back';
import { FACTORY_CABINET } from '../core/cabinet';
import type { CustomBox } from '../core/box';
import { NumberInput } from './NumberInput';

const { backMargin, rebateWidth, grooveOffset, grooveDepth } = FACTORY_CABINET;

const FRESH: Record<BackStyle, BackSpec> = {
  overlay: { style: 'overlay', margin: backMargin },
  rebate: { style: 'rebate', width: rebateWidth },
  groove: { style: 'groove', offset: grooveOffset, depth: grooveDepth },
  none: { style: 'none' },
};

interface Props {
  locale: Locale;
  box: CustomBox;
  onChange: (box: CustomBox) => void;
}

export function BackSettings({ locale, box, onChange }: Props) {
  const { params, boards } = box;
  if (!takesBack(params, boards)) return null;
  const spec = backOf(params, boards);
  const apply = (next: BackSpec) => onChange({ ...box, boards: setBack(params, boards, next) });

  const number = (label: string, value: number, next: (value: number) => BackSpec) => (
    <NumberInput
      key={`${box.id}:${spec.style}:${label}`}
      locale={locale}
      label={label}
      value={value}
      error={validBack(params, spec) ? null : t(locale, 'design.invalid.groove')}
      onChange={(typed) => apply(next(typed))}
    />
  );

  return (
    <div className="grid grid-cols-2 items-end gap-3">
      <label className="field col-span-2">
        {t(locale, 'design.back')}
        <select
          className="input w-full"
          value={spec.style}
          onChange={(event) => apply(FRESH[event.target.value as BackStyle])}
        >
          {BACK_STYLES.map((style) => (
            <option key={style} value={style}>
              {t(locale, `design.back.${style}`)}
            </option>
          ))}
        </select>
      </label>
      {spec.style === 'overlay' &&
        number(t(locale, 'design.backMargin'), spec.margin, (margin) => ({ ...spec, margin }))}
      {spec.style === 'rebate' &&
        number(t(locale, 'design.rebateWidth'), spec.width, (width) => ({ ...spec, width }))}
      {spec.style === 'groove' && (
        <>
          {number(t(locale, 'design.grooveOffset'), spec.offset, (offset) => ({ ...spec, offset }))}
          {number(t(locale, 'design.grooveDepth'), spec.depth, (depth) => ({ ...spec, depth }))}
        </>
      )}
    </div>
  );
}
