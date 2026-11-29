// A material of one board's own: decor, kind, name and colour.
import { t, type Locale } from '../../i18n';
import { DECORS, KINDS, type Kind, type Surface } from '../core/finish';

interface Props {
  locale: Locale;
  /** The board's name, put before each field's. */
  name: string;
  value: Surface | undefined;
  /** What choosing nothing is called. */
  unset: string;
  onChange: (surface: Surface | undefined) => void;
}

export function SurfaceFields({ locale, name, value, unset, onChange }: Props) {
  const change = (part: Partial<Surface>) => onChange({ ...value!, ...part });
  return (
    <>
      <select
        className="input w-full"
        aria-label={`${name}: ${t(locale, 'finish.decor')}`}
        value={value ? (DECORS.find((d) => d.colour === value.colour)?.id ?? 'own') : ''}
        onChange={(event) => {
          const decor = DECORS.find((d) => d.id === event.target.value);
          if (!event.target.value) return onChange(undefined);
          onChange({
            kind: value?.kind ?? 'chipboard',
            decor: decor ? t(locale, `decor.${decor.id}`) : (value?.decor ?? ''),
            colour: decor?.colour ?? value?.colour ?? '#cccccc',
            grain: decor?.grain ?? value?.grain ?? false,
          });
        }}
      >
        <option value="">{unset}</option>
        {DECORS.map((d) => (
          <option key={d.id} value={d.id}>
            {t(locale, `decor.${d.id}`)}
          </option>
        ))}
        <option value="own">{t(locale, 'finish.own')}</option>
      </select>
      {value && (
        <>
          <select
            className="input w-full"
            aria-label={`${name}: ${t(locale, 'finish.kind')}`}
            value={value.kind}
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
              value={value.decor}
              onChange={(event) => change({ decor: event.target.value })}
            />
            <input
              type="color"
              className="h-9 w-12 cursor-pointer rounded border border-slate-300"
              aria-label={`${name}: ${t(locale, 'finish.colour')}`}
              value={value.colour}
              onChange={(event) => change({ colour: event.target.value })}
            />
          </div>
        </>
      )}
    </>
  );
}
