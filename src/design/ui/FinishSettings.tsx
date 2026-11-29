// What the body and the fronts of a box are made of.
import { t, type Locale } from '../../i18n';
import {
  DECORS,
  facedThin,
  KINDS,
  millable,
  PLAIN_MILLING,
  PATTERNS,
  keepsGrain,
  usualThickness,
  type Finish,
  type FrontSurface,
  type Kind,
  type Pattern,
  type Surface,
} from '../core/finish';
import { MillingFields } from './MillingFields';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  finish: Finish | undefined;
  /** A thickness comes along when the kind of board brings a usual one with it. */
  onChange: (finish: Finish | undefined, resize?: { slot: keyof Finish; value: number }) => void;
  /** The board thicknesses of the body and the fronts, mm. */
  thickness: { body: number; front: number; drawer: number };
  /** Whether the box can hold drawers. */
  drawers: boolean;
  onThickness: (slot: keyof Finish, value: number) => void;
}

export function FinishSettings({ locale, finish, onChange, thickness, onThickness, drawers }: Props) {
  const set = (slot: keyof Finish, surface: Surface | FrontSurface | undefined, size?: number) => {
    const next = { ...finish, [slot]: surface };
    if (!surface) delete next[slot];
    onChange(
      Object.keys(next).length > 0 ? next : undefined,
      size === undefined ? undefined : { slot, value: size },
    );
  };

  const fields = (slot: keyof Finish) => {
    const surface = finish?.[slot];
    const name = t(locale, `finish.${slot}`);
    const label = (key: 'decor' | 'kind' | 'name' | 'colour' | 'pattern') =>
      `${name}: ${t(locale, `finish.${key}`)}`;
    const change = (part: Partial<FrontSurface>) => set(slot, { ...surface!, ...part });
    const preset = DECORS.find(
      (d) => d.colour === surface?.colour && t(locale, `decor.${d.id}`) === surface.decor,
    );
    return (
      <fieldset key={slot} className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{name}</legend>
        <NumberInput
          locale={locale}
          label={t(locale, `finish.thickness.${slot}`)}
          value={thickness[slot]}
          onChange={(value) => value > 0 && onThickness(slot, value)}
        />
        <select
          className="input w-full"
          aria-label={label('decor')}
          value={surface ? (preset?.id ?? 'own') : ''}
          onChange={(event) => {
            const decor = DECORS.find((d) => d.id === event.target.value);
            if (event.target.value === '') return set(slot, undefined);
            const next: Surface = {
              kind: surface?.kind ?? 'chipboard',
              decor: decor ? t(locale, `decor.${decor.id}`) : (surface?.decor ?? ''),
              colour: decor?.colour ?? surface?.colour ?? '#cccccc',
              grain: decor?.grain ?? surface?.grain ?? false,
            };
            // A wooden board has a grain; the box below can still be unticked.
            next.grain ||= keepsGrain(next);
            // A new decor keeps what is milled.
            set(slot, slot === 'front' ? { pattern: 'smooth', ...finish?.front, ...next } : next);
          }}
        >
          <option value="">{t(locale, 'finish.unset')}</option>
          {DECORS.map((d) => (
            <option key={d.id} value={d.id}>
              {t(locale, `decor.${d.id}`)}
            </option>
          ))}
          <option value="own">{t(locale, 'finish.own')}</option>
        </select>
        {surface && (
          <>
            <select
              className="input w-full"
              aria-label={label('kind')}
              value={surface.kind}
              onChange={(event) => {
                const kind = event.target.value as Kind;
                // A thickness set by hand stays; a usual one follows the kind.
                const usual = thickness[slot] === usualThickness(surface.kind);
                const size = usualThickness(kind);
                const grain = surface.grain || keepsGrain({ ...surface, kind });
                set(slot, { ...surface, kind, grain }, usual && size !== thickness[slot] ? size : undefined);
              }}
            >
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(locale, `finish.kind.${kind}`)}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <input
                className="input min-w-0 flex-1"
                aria-label={label('name')}
                placeholder={t(locale, 'finish.name')}
                value={surface.decor}
                onChange={(event) => {
                  const decor = event.target.value;
                  change({ decor, grain: surface.grain || keepsGrain({ ...surface, decor }) });
                }}
              />
              <input
                type="color"
                className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                aria-label={label('colour')}
                value={surface.colour}
                onChange={(event) => change({ colour: event.target.value })}
              />
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={surface.grain}
                onChange={(event) => change({ grain: event.target.checked })}
              />
              {t(locale, 'finish.grain')}
            </label>
            {slot === 'front' && (
              <>
              <label className="field">
                {t(locale, 'finish.pattern')}
                <select
                  className="input w-full"
                  aria-label={label('pattern')}
                  value={(surface as FrontSurface).pattern}
                  onChange={(event) => change({ pattern: event.target.value as Pattern })}
                >
                  {PATTERNS.map((pattern) => (
                    <option key={pattern} value={pattern}>
                      {t(locale, `finish.pattern.${pattern}`)}
                    </option>
                  ))}
                </select>
              </label>
              {(surface as FrontSurface).pattern !== 'smooth' && (
                <>
                  <MillingFields
                    locale={locale}
                    appliedOnly={!millable(surface.kind)}
                    prefix={name}
                    value={{ ...PLAIN_MILLING, ...(surface as FrontSurface) }}
                    onChange={change}
                  />
                  {facedThin(surface.kind) && !(surface as FrontSurface).applied && (
                    <p className="text-sm text-amber-700">{t(locale, 'finish.thin')}</p>
                  )}
                </>
              )}
              </>
            )}
          </>
        )}
      </fieldset>
    );
  };

  return (
    <details open={!!finish}>
      <summary className="cursor-pointer text-sm font-semibold">{t(locale, 'finish.title')}</summary>
      <div className="mt-2 flex flex-col gap-4">
        {fields('body')}
        {fields('front')}
        {drawers && (
          <>
            {fields('drawer')}
            <p className="muted">{t(locale, 'finish.drawerHint')}</p>
          </>
        )}
      </div>
    </details>
  );
}
