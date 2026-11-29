// One door or drawer front's own handle and material; left alone, the box's.
import { t, type Locale } from '../../i18n';
import { DECORS, KINDS, type Kind, type Surface } from '../core/finish';
import type { FrontOptions } from '../core/fronts';
import { HandleFields } from './HandleFields';

interface Props {
  locale: Locale;
  /** The front's name, put before each field's. */
  name: string;
  options: FrontOptions | undefined;
  drawer: boolean;
  onChange: (part: Partial<FrontOptions>) => void;
}

export function FrontFields({ locale, name, options, drawer, onChange }: Props) {
  const surface = options?.surface;
  const change = (part: Partial<Surface>) => onChange({ surface: { ...surface!, ...part } });
  return (
    <div className="flex flex-col gap-2">
      <HandleFields
        locale={locale}
        name={name}
        value={options?.handle}
        unset={t(locale, 'handle.asBox')}
        drawer={drawer}
        onChange={(handle) => onChange({ handle })}
      />
      <select
        className="input w-full"
        aria-label={`${name}: ${t(locale, 'finish.decor')}`}
        value={surface ? (DECORS.find((d) => d.colour === surface.colour)?.id ?? 'own') : ''}
        onChange={(event) => {
          const decor = DECORS.find((d) => d.id === event.target.value);
          if (!event.target.value) return onChange({ surface: undefined });
          onChange({
            surface: {
              kind: surface?.kind ?? 'chipboard',
              decor: decor ? t(locale, `decor.${decor.id}`) : (surface?.decor ?? ''),
              colour: decor?.colour ?? surface?.colour ?? '#cccccc',
              grain: decor?.grain ?? surface?.grain ?? false,
            },
          });
        }}
      >
        <option value="">{t(locale, 'handle.materialAsBox')}</option>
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
            aria-label={`${name}: ${t(locale, 'finish.kind')}`}
            value={surface.kind}
            onChange={(event) => change({ kind: event.target.value as Kind })}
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
              aria-label={`${name}: ${t(locale, 'finish.name')}`}
              value={surface.decor}
              onChange={(event) => change({ decor: event.target.value })}
            />
            <input
              type="color"
              className="h-9 w-12 cursor-pointer rounded border border-slate-300"
              aria-label={`${name}: ${t(locale, 'finish.colour')}`}
              value={surface.colour}
              onChange={(event) => change({ colour: event.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}
