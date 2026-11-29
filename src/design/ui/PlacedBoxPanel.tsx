// The settings of one box in the composition: its size, links and place.
import { t, type Locale } from '../../i18n';
import {
  attach,
  detach,
  editBox,
  followers,
  link,
  setAngle,
  setDimension,
  SIDES,
  type AttachSide,
  type Composition,
  type Linkable,
  type ResolvedBox,
} from '../core/composition';
import type { Axis, Vector } from '../core/cabinet';
import { NumberInput } from './NumberInput';

const FIELDS: Linkable[] = ['W', 'H', 'D'];
const AXES: Axis[] = ['x', 'y', 'z'];

interface Props {
  locale: Locale;
  composition: Composition;
  resolved: ResolvedBox;
  names: Map<string, string>;
  onChange: (composition: Composition) => void;
}

export function PlacedBoxPanel({ locale, composition, resolved, names, onChange }: Props) {
  const { placed, box, position } = resolved;
  const { id, placement } = placed;
  const free = followers(composition, id);
  const others = composition.boxes.filter((p) => !free.has(p.id));

  const move = (axis: Axis, value: number) => {
    if (placement.kind === 'free') onChange(detach(composition, id, { ...position, [axis]: value }));
    else
      onChange(
        attach(composition, id, placement.to, placement.side, {
          ...placement.offset,
          [axis]: value,
        }),
      );
  };
  const shown: Vector = placement.kind === 'free' ? position : placement.offset;

  const angle = placed.angle ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <label className="field">
        {t(locale, 'library.name')}
        <input
          className="input w-full"
          placeholder={names.get(id)}
          value={placed.box.name}
          onChange={(event) =>
            onChange(editBox(composition, id, { ...box, name: event.target.value }))
          }
        />
      </label>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{t(locale, 'panel.size')}</legend>
        {FIELDS.map((field) => {
          const linked = placed.links[field];
          const name = t(locale, `design.${field}`);
          return (
            <div key={field} className="grid grid-cols-2 items-end gap-3">
              <NumberInput
                key={`${id}:${field}:${box.params[field]}`}
                locale={locale}
                label={name}
                value={box.params[field]}
                onChange={(value) => onChange(setDimension(composition, id, field, value))}
              />
              <label className="field">
                {t(locale, 'compose.linkOf', { field: name })}
                <select
                  className="input w-full"
                  value={linked?.parameter ?? ''}
                  onChange={(event) =>
                    onChange(
                      link(
                        composition,
                        id,
                        field,
                        event.target.value
                          ? { parameter: event.target.value, offset: 0 }
                          : null,
                      ),
                    )
                  }
                >
                  <option value="">{t(locale, 'compose.ownValue')}</option>
                  {composition.parameters.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {linked && (
                <div className="col-start-2">
                  <NumberInput
                    key={`${id}:${field}:${linked.parameter}`}
                    locale={locale}
                    label={t(locale, 'compose.offsetOf', { field: name })}
                    value={linked.offset}
                    onChange={(offset) =>
                      onChange(link(composition, id, field, { ...linked, offset }))
                    }
                  />
                </div>
              )}
            </div>
          );
        })}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">{t(locale, 'compose.place')}</legend>
        <div className="grid grid-cols-2 gap-3">
          <label className="field">
            {t(locale, 'compose.attachedTo')}
            <select
              className="input w-full"
              value={placement.kind === 'attached' ? placement.to : ''}
              onChange={(event) =>
                onChange(
                  event.target.value
                    ? attach(
                        composition,
                        id,
                        event.target.value,
                        placement.kind === 'attached' ? placement.side : '+x',
                      )
                    : detach(composition, id),
                )
              }
            >
              <option value="">{t(locale, 'compose.free')}</option>
              {others.map((p) => (
                <option key={p.id} value={p.id}>
                  {names.get(p.id)}
                </option>
              ))}
            </select>
          </label>
          {placement.kind === 'attached' && (
            <label className="field">
              {t(locale, 'compose.side')}
              <select
                className="input w-full"
                value={placement.side}
                onChange={(event) =>
                  onChange(attach(composition, id, placement.to, event.target.value as AttachSide))
                }
              >
                {SIDES.map((side) => (
                  <option key={side} value={side}>
                    {t(locale, `compose.side.${side}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
          <NumberInput
            key={`${id}:angle:${angle}`}
            locale={locale}
            label={t(locale, 'compose.angle')}
            value={angle}
            onChange={(value) => onChange(setAngle(composition, id, value))}
          />
          {[-90, 90].map((by) => (
            <button
              key={by}
              type="button"
              className="btn"
              aria-label={t(locale, 'compose.turnBy', { n: by > 0 ? '+90' : '−90' })}
              onClick={() => onChange(setAngle(composition, id, angle + by))}
            >
              {by > 0 ? '+90°' : '−90°'}
            </button>
          ))}
        </div>
        <p className="muted">{t(locale, 'compose.angleHint')}</p>
        <div className="grid grid-cols-3 gap-3">
          {AXES.map((axis) => (
            <NumberInput
              key={`${id}:${placement.kind}:${axis}:${shown[axis]}`}
              locale={locale}
              label={t(locale, `compose.${placement.kind === 'free' ? 'at' : 'shift'}.${axis}`)}
              value={Math.round(shown[axis] * 1000) / 1000}
              onChange={(value) => move(axis, value)}
            />
          ))}
        </div>
      </fieldset>
    </div>
  );
}
