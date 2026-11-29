// Handles for the box's doors and drawers, and the fronts that differ.
import { t, type Locale } from '../../i18n';
import type { Board } from '../core/cabinet';
import { DECORS, KINDS, type Kind, type Surface } from '../core/finish';
import {
  HANDLE_PLACES,
  HANDLE_TYPES,
  PLAIN_HANDLE,
  SPACINGS,
  type Dressed,
  type FrontOptions,
  type Handle,
  type HandlePlace,
  type HandleType,
} from '../core/fronts';
import { NumberInput } from './NumberInput';

interface Props extends Dressed {
  locale: Locale;
  /** The built boards, whose fronts can be set one by one. */
  boards: Board[];
  onChange: (change: Dressed) => void;
}

function HandleFields(props: {
  locale: Locale;
  name: string;
  value: Handle | undefined;
  /** What choosing nothing is called. */
  unset: string;
  drawer: boolean;
  onChange: (handle: Handle | undefined) => void;
}) {
  const { locale, name, value, unset, drawer, onChange } = props;
  const label = (key: 'type' | 'spacing' | 'name' | 'colour' | 'place') =>
    `${name}: ${t(locale, `handle.${key}`)}`;
  const change = (part: Partial<Handle>) => onChange({ ...value!, ...part });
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
              ? { ...PLAIN_HANDLE, ...(drawer && { fromEnd: 50 }), ...value, type }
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

export function FrontSettings({ locale, boards, handles, fronts, onChange }: Props) {
  const faces = boards.filter(
    (b) => !b.hardware && (b.role === 'door' || b.role === 'drawerFront' || b.role === 'blind'),
  );
  const names = faces.map((board, i) => {
    const name = board.name?.trim() || t(locale, `design.role.${board.role}`);
    const same = faces.filter((b) => b.role === board.role);
    return same.length > 1
      ? `${name} ${faces.slice(0, i + 1).filter((b) => b.role === board.role).length}`
      : name;
  });

  const usual = (slot: 'door' | 'drawer', handle: Handle | undefined) =>
    onChange({ handles: { ...handles, [slot]: handle }, fronts });
  const own = (id: string, part: Partial<FrontOptions>) => {
    const next = { ...fronts, [id]: { ...fronts?.[id], ...part } };
    if (!next[id]!.handle && !next[id]!.surface) delete next[id];
    onChange({ handles, fronts: Object.keys(next).length > 0 ? next : undefined });
  };

  return (
    <details open={!!handles || !!fronts}>
      <summary className="cursor-pointer text-sm font-semibold">{t(locale, 'handle.title')}</summary>
      <div className="mt-2 flex flex-col gap-3">
        {(['door', 'drawer'] as const).map((slot) => (
          <fieldset key={slot} className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-semibold">{t(locale, `handle.${slot}`)}</legend>
            <HandleFields
              locale={locale}
              name={t(locale, `handle.${slot}`)}
              value={handles?.[slot]}
              unset={t(locale, 'handle.type.none')}
              drawer={slot === 'drawer'}
              onChange={(handle) => usual(slot, handle)}
            />
          </fieldset>
        ))}
        {faces.length > 0 && (
          <p className="text-sm font-semibold">{t(locale, 'handle.single')}</p>
        )}
        {faces.map((board, i) => {
          const options = fronts?.[board.id];
          const surface = options?.surface;
          const change = (part: Partial<Surface>) => own(board.id, { surface: { ...surface!, ...part } });
          return (
            <details key={board.id} className="rounded border border-slate-200 p-2">
              <summary className="cursor-pointer text-sm">
                {names[i]}
                {options && ' ●'}
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                <HandleFields
                  locale={locale}
                  name={names[i]!}
                  value={options?.handle}
                  unset={t(locale, 'handle.asBox')}
                  drawer={board.role === 'drawerFront'}
                  onChange={(handle) => own(board.id, { handle })}
                />
                <select
                  className="input w-full"
                  aria-label={`${names[i]}: ${t(locale, 'finish.decor')}`}
                  value={surface ? (DECORS.find((d) => d.colour === surface.colour)?.id ?? 'own') : ''}
                  onChange={(event) => {
                    const decor = DECORS.find((d) => d.id === event.target.value);
                    if (!event.target.value) return own(board.id, { surface: undefined });
                    own(board.id, {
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
                      aria-label={`${names[i]}: ${t(locale, 'finish.kind')}`}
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
                        aria-label={`${names[i]}: ${t(locale, 'finish.name')}`}
                        value={surface.decor}
                        onChange={(event) => change({ decor: event.target.value })}
                      />
                      <input
                        type="color"
                        className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                        aria-label={`${names[i]}: ${t(locale, 'finish.colour')}`}
                        value={surface.colour}
                        onChange={(event) => change({ colour: event.target.value })}
                      />
                    </div>
                  </>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </details>
  );
}
