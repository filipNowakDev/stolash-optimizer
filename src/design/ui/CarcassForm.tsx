import { t, type Locale, type MessageId } from '../../i18n';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import { CHOICES, type CabinetError, type CarcassParams, type NumericParam } from '../core/cabinet';
import { LegsField } from './LegsField';

const SIZES: [NumericParam, number, number][] = [
  ['W', 200, 1500],
  ['H', 200, 2500],
  ['D', 150, 800],
];

type ChoiceKey = keyof typeof CHOICES;
type Field = ChoiceKey | NumericParam;

const GROUPS: { id: 'construction' | 'back' | 'shelves' | 'fronts' | 'blind'; fields: Field[] }[] = [
  { id: 'construction', fields: ['joint', 'topStyle', 'railDepth', 'T', 'split'] },
  { id: 'back', fields: ['back', 'Tb', 'backMargin', 'rebateWidth', 'grooveDepth', 'grooveOffset', 'backClearance'] },
  { id: 'shelves', fields: ['shelves', 'shelfType', 'shelfClearance', 'shelfSetback'] },
  { id: 'fronts', fields: ['doors', 'doorMount', 'Tf', 'reveal', 'doorGap'] },
  { id: 'blind', fields: ['blind', 'blindWidth', 'blindMount'] },
];

/** Fields that mean nothing with the current choices are left out. */
const applies = (field: Field, p: CarcassParams) => {
  if (field === 'railDepth') return p.topStyle === 'rails';
  if (field === 'backMargin') return p.back === 'overlay';
  if (field === 'grooveDepth' || field === 'grooveOffset') return p.back === 'groove';
  if (field === 'rebateWidth') return p.back === 'rebate';
  if (field === 'backClearance') return p.back === 'groove' || p.back === 'rebate';
  if (field === 'shelfClearance') return p.shelfType === 'adjustable';
  if (field === 'blindWidth') return p.blind !== 'none';
  if (field === 'blindMount') return p.blind !== 'none' && p.doorMount === 'overlay';
  return true;
};

const isChoice = (field: Field): field is ChoiceKey => field in CHOICES;

export type Drafts = Partial<Record<NumericParam, string>>;

interface Props {
  locale: Locale;
  params: CarcassParams;
  errors: CabinetError[];
  /** What is typed in the number fields, kept by the parent so it can block cut lists. */
  drafts: Drafts;
  onDrafts: (drafts: Drafts) => void;
  onChange: (params: CarcassParams) => void;
}

export function CarcassForm({ locale, params, errors, drafts, onDrafts, onChange }: Props) {
  const text = (field: NumericParam) => drafts[field] ?? formatNumber(locale, params[field]);
  const type = (field: NumericParam, value: string) => {
    onDrafts({ ...drafts, [field]: value });
    const number = parseInput(value);
    if (number !== null) onChange({ ...params, [field]: number });
  };
  const error = (field: NumericParam) => {
    const draft = drafts[field];
    if (draft !== undefined && parseInput(draft) === null) return t(locale, 'invalid.nonNegative');
    const found = errors.find((e) => e.field === field);
    return found ? t(locale, `design.invalid.${found.reason}`) : null;
  };

  const numberField = (field: NumericParam) => {
    const message = error(field);
    return (
      <label key={field} className="field">
        {t(locale, `design.${field}`)}
        <input
          inputMode="decimal"
          className="input w-full"
          aria-invalid={message !== null}
          value={text(field)}
          onChange={(event) => type(field, event.target.value)}
        />
        {message && <span className="font-normal text-red-700">{message}</span>}
      </label>
    );
  };

  const choiceField = (field: ChoiceKey) => (
    <label key={field} className="field">
      {t(locale, `design.${field}`)}
      <select
        className="input"
        value={params[field]}
        onChange={(event) => onChange({ ...params, [field]: event.target.value })}
      >
        {CHOICES[field].map((value) => (
          <option key={value} value={value}>
            {t(locale, `design.${field}.${value}` as MessageId)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      {SIZES.map(([field, min, max]) => (
        <div key={field} className="flex flex-col gap-1">
          {numberField(field)}
          <input
            type="range"
            min={min}
            max={max}
            aria-label={`${t(locale, `design.${field}`)} (${t(locale, 'design.slider')})`}
            className="accent-indigo-600"
            value={params[field]}
            onChange={(event) => type(field, event.target.value)}
          />
        </div>
      ))}
      {GROUPS.map(({ id, fields }) => (
        <fieldset key={id} className="grid grid-cols-2 items-start gap-3">
          <legend className="mb-2 font-semibold">{t(locale, `design.group.${id}`)}</legend>
          {fields
            .filter((field) => applies(field, params))
            .map((field) => (isChoice(field) ? choiceField(field) : numberField(field)))}
          {id === 'construction' && params.split > 0 && (
            <button type="button" className="btn col-span-full" onClick={() => onChange({ ...params, split: 0 })}>
              {t(locale, 'design.removeSplit')}
            </button>
          )}
          {id === 'construction' && (
            <LegsField
              locale={locale}
              legs={params.legs}
              base={params.base}
              setback={params.plinthSetback}
              onChange={(change) => onChange({ ...params, ...change })}
            />
          )}
        </fieldset>
      ))}
    </>
  );
}
