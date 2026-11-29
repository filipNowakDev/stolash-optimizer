// A handle or TIP-ON, and where it goes.
import { t, type Locale } from '../../i18n';
import {
  HANDLE_COLOURS,
  HANDLE_PLACES,
  HANDLE_TYPES,
  PLAIN_HANDLE,
  SPACINGS,
  type Handle,
  type HandlePlace,
  type HandleType,
} from '../core/fronts';
import { useDefaults } from './defaultsContext';
import { NumberInput } from './NumberInput';

export function HandleFields(props: {
  locale: Locale;
  name: string;
  value: Handle | undefined;
  /** What choosing nothing is called. */
  unset: string;
  drawer: boolean;
  onChange: (handle: Handle | undefined) => void;
}) {
  const { locale, name, value, unset, drawer, onChange } = props;
  /** A newly chosen handle looks like the default one for its kind of front. */
  const usual = useDefaults().handles?.[drawer ? 'drawer' : 'door'];
  const label = (key: 'type' | 'spacing' | 'name' | 'colour' | 'place') =>
    `${name}: ${t(locale, `handle.${key}`)}`;
  const change = (part: Partial<Handle>) => onChange({ ...value!, ...part });
  const colours = [...HANDLE_COLOURS.metal, ...HANDLE_COLOURS.solid];
  // A handle nobody has named yet has no preset chosen, so picking one names it.
  const preset = value?.name ? colours.find((c) => c.colour === value.colour)?.id : undefined;
  return (
    <div className="flex flex-col gap-2">
      <select
        className="input w-full"
        aria-label={label('type')}
        value={value?.type ?? ''}
        onChange={(event) => {
          const type = event.target.value as HandleType | '';
          onChange(
            type
              ? { ...PLAIN_HANDLE, ...(drawer && { fromEnd: 50 }), ...usual, ...value, type }
              : undefined,
          );
        }}
      >
        <option value="">{unset}</option>
        {HANDLE_TYPES.map((type) => (
          <option key={type} value={type}>
            {t(locale, `handle.type.${type}`)}
          </option>
        ))}
      </select>
      {value && (value.type === 'bar' || value.type === 'knob') && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {value.type === 'bar' && (
              <select
                className="input"
                aria-label={label('spacing')}
                value={value.spacing}
                onChange={(event) => change({ spacing: Number(event.target.value) })}
              >
                {SPACINGS.map((spacing) => (
                  <option key={spacing} value={spacing}>
                    {t(locale, 'handle.holes', { mm: spacing })}
                  </option>
                ))}
              </select>
            )}
            <select
              className="input"
              aria-label={label('place')}
              value={value.place}
              onChange={(event) => change({ place: event.target.value as HandlePlace })}
            >
              {HANDLE_PLACES.map((place) => (
                <option key={place} value={place}>
                  {t(locale, `handle.place.${place}`)}
                </option>
              ))}
            </select>
          </div>
          <select
            className="input w-full"
            aria-label={`${name}: ${t(locale, 'handle.preset')}`}
            value={preset ?? ''}
            onChange={(event) => {
              const picked = colours.find((c) => c.id === event.target.value);
              if (picked) {
                change({ colour: picked.colour, name: t(locale, `handleColour.${picked.id}`) });
              }
            }}
          >
            <option value="">{t(locale, 'handle.preset.pick')}</option>
            {(['metal', 'solid'] as const).map((group) => (
              <optgroup key={group} label={t(locale, `handle.preset.${group}`)}>
                {HANDLE_COLOURS[group].map(({ id }) => (
                  <option key={id} value={id}>
                    {t(locale, `handleColour.${id}`)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <input
              className="input min-w-0 flex-1"
              aria-label={label('name')}
              placeholder={t(locale, 'handle.name')}
              value={value.name}
              onChange={(event) => change({ name: event.target.value })}
            />
            <input
              type="color"
              className="h-9 w-12 cursor-pointer rounded border border-slate-300"
              aria-label={label('colour')}
              value={value.colour}
              onChange={(event) => change({ colour: event.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 items-end gap-2">
            {!drawer && (
              <NumberInput
                locale={locale}
                label={t(locale, 'handle.fromSide')}
                value={value.fromSide}
                onChange={(fromSide) => fromSide >= 0 && change({ fromSide })}
              />
            )}
            {value.place !== 'middle' && (
              <NumberInput
                locale={locale}
                label={t(locale, 'handle.fromEnd')}
                value={value.fromEnd}
                onChange={(fromEnd) => fromEnd >= 0 && change({ fromEnd })}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
