import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { CustomBox } from '../core/box';
import type { Axis, Face, MaterialSlot } from '../core/cabinet';
import {
  atBox,
  atFace,
  AXES,
  buildCustom,
  fitShelf,
  isLength,
  newBoard,
  removeBoard,
  type CustomBoard,
  type CustomError,
  type CustomParams,
  type End,
  type Placing,
  type Ref,
  type Side,
} from '../core/custom';
import { NumberInput } from './NumberInput';
import { RotateForm } from './RotateForm';
import { ShapeForm } from './ShapeForm';

const PARAMS: (keyof CustomParams)[] = ['W', 'H', 'D', 'T', 'Tf', 'Tb'];
const SLOTS: MaterialSlot[] = ['carcass', 'front', 'back'];

/** Board labels for lists: the name or role, numbered when several share it. */
export function boardLabels(locale: Locale, boards: CustomBoard[]): Map<string, string> {
  const base = (b: CustomBoard) => b.name?.trim() || t(locale, `design.role.${b.role}`);
  const seen = new Map<string, number>();
  return new Map(
    boards.map((board) => {
      const name = base(board);
      const n = (seen.get(name) ?? 0) + 1;
      seen.set(name, n);
      const shared = boards.filter((b) => base(b) === name).length > 1;
      return [board.id, shared ? `${name} ${n}` : name];
    }),
  );
}

const refValue = (ref: Ref) => (ref.to === null ? `box:${ref.at}` : `${ref.side}:${ref.to}`);

const parseRef = (value: string): Ref => {
  const at = value.indexOf(':');
  const [kind, rest] = [value.slice(0, at), value.slice(at + 1)];
  return kind === 'box' ? atBox(Number(rest)) : atFace(rest, kind as Side);
};

interface Props {
  locale: Locale;
  box: CustomBox;
  errors: CustomError[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (box: CustomBox) => void;
}

export function CustomForm({ locale, box, errors, selected, onSelect, onChange }: Props) {
  const { params, boards } = box;
  const labels = boardLabels(locale, boards);
  const board = boards.find((b) => b.id === selected);

  const change = (next: CustomBoard) =>
    onChange({ ...box, boards: boards.map((b) => (b.id === next.id ? next : b)) });
  const add = (next: CustomBoard) => {
    onChange({ ...box, boards: [...boards, next] });
    onSelect(next.id);
  };

  const faceName = (axis: Axis, side: Side) => t(locale, `custom.face.${axis}.${side}`);
  const percent = (at: number) => `${formatNumber(locale, at * 100, 1)}%`;

  /** What a face can be measured from, on one axis. */
  const options = (axis: Axis, current: Ref) => {
    const places = [0, 0.5, 1];
    if (current.to === null && !places.includes(current.at)) places.push(current.at);
    return (
      <>
        {places.map((at) => (
          <option key={at} value={`box:${at}`}>
            {at === 0
              ? t(locale, 'custom.boxAt', { place: faceName(axis, 'min') })
              : at === 1
                ? t(locale, 'custom.boxAt', { place: faceName(axis, 'max') })
                : t(locale, 'custom.boxAt', { place: percent(at) })}
          </option>
        ))}
        {boards
          .filter((b) => b.id !== board!.id && !b.tilt)
          .flatMap((b) =>
            (['min', 'max'] as const).map((side) => (
              <option key={`${side}:${b.id}`} value={`${side}:${b.id}`}>
                {labels.get(b.id)}: {faceName(axis, side)}
              </option>
            )),
          )}
      </>
    );
  };

  const setPlacing = (axis: Axis, placing: Placing) =>
    change({ ...board!, axes: { ...board!.axes, [axis]: placing } });

  const refFields = (axis: Axis, key: string, label: string, ref: Ref, set: (ref: Ref) => void) => (
    <>
      <label className="field">
        {label}
        <select
          className="input w-full"
          value={refValue(ref)}
          // A newly chosen face is snapped to: the offset starts at zero.
          onChange={(event) => set(parseRef(event.target.value))}
        >
          {options(axis, ref)}
        </select>
      </label>
      <NumberInput
        key={`${board!.id}:${axis}:${key}:${refValue(ref)}`}
        locale={locale}
        label={`${label}: ${t(locale, 'custom.offset')}`}
        value={ref.offset}
        onChange={(offset) => set({ ...ref, offset })}
      />
    </>
  );

  const endFields = (axis: Axis, placing: { from: End; to: End }, key: 'from' | 'to') => {
    const end = placing[key];
    const other = placing[key === 'from' ? 'to' : 'from'];
    const set = (next: End) => setPlacing(axis, { ...placing, [key]: next });
    const label = t(locale, `custom.${key}`);
    const name = `${t(locale, `custom.axis.${axis}`)}, ${label}`;
    return (
      <>
        <label className="field col-span-2">
          {name}
          <select
            className="input w-full"
            value={isLength(end) ? 'length' : refValue(end)}
            onChange={(event) =>
              set(
                event.target.value === 'length'
                  ? { length: 100 }
                  : parseRef(event.target.value),
              )
            }
          >
            {!isLength(other) && <option value="length">{t(locale, 'custom.length')}</option>}
            {options(axis, isLength(end) ? atBox(0) : end)}
          </select>
        </label>
        <div className="col-span-2">
          <NumberInput
            key={`${board!.id}:${axis}:${key}:${isLength(end) ? 'length' : refValue(end)}`}
            locale={locale}
            label={`${name}: ${t(locale, isLength(end) ? 'custom.mm' : 'custom.offset')}`}
            value={isLength(end) ? end.length : end.offset}
            onChange={(value) =>
              set(isLength(end) ? { length: value } : { ...end, offset: value })
            }
          />
        </div>
      </>
    );
  };

  const errorText = (error: CustomError) =>
    `${error.board ? `${labels.get(error.board)}: ` : ''}${t(locale, `custom.invalid.${error.reason}`)}`;

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {PARAMS.map((field) => (
          <NumberInput
            key={`${box.id}:${field}`}
            locale={locale}
            label={t(locale, `design.${field}`)}
            value={params[field]}
            error={
              errors.some((e) => e.field === field) ? t(locale, 'design.invalid.positive') : null
            }
            onChange={(value) => onChange({ ...box, params: { ...params, [field]: value } })}
          />
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {AXES.map((axis) => (
          <button
            key={axis}
            type="button"
            className="btn"
            onClick={() => {
              const next = newBoard(crypto.randomUUID(), axis);
              add(axis === 'y' ? fitShelf(params, boards, next) : next);
            }}
          >
            {t(locale, `custom.add.${axis}`)}
          </button>
        ))}
      </div>

      {boards.length === 0 ? (
        <p className="muted">{t(locale, 'custom.empty')}</p>
      ) : (
        <ul aria-label={t(locale, 'custom.boards')} className="max-h-56 overflow-y-auto">
          {boards.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                aria-pressed={b.id === selected}
                className="w-full cursor-pointer rounded px-2 py-1 text-left text-sm aria-pressed:bg-indigo-50 aria-pressed:font-semibold aria-pressed:text-indigo-700"
                onClick={() => onSelect(b.id === selected ? null : b.id)}
              >
                {labels.get(b.id)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {errors
        .filter((e) => e.board)
        .map((error) => (
          <p key={`${error.board}:${error.axis}`} role="alert" className="text-sm text-red-700">
            {errorText(error)}
          </p>
        ))}

      {board && (
        <fieldset key={board.id} className="grid grid-cols-2 items-start gap-3">
          <legend className="mb-2 font-semibold">{labels.get(board.id)}</legend>
          <label className="field col-span-2">
            {t(locale, 'custom.name')}
            <input
              className="input w-full"
              placeholder={t(locale, `design.role.${board.role}`)}
              value={board.name ?? ''}
              onChange={(event) => change({ ...board, name: event.target.value })}
            />
          </label>
          <label className="field">
            {t(locale, 'role.material')}
            <select
              className="input w-full"
              value={board.material}
              onChange={(event) =>
                change({ ...board, material: event.target.value as MaterialSlot })
              }
            >
              {SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {t(locale, `design.material.${slot}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t(locale, 'custom.orientation')}
            <select
              className="input w-full"
              value={board.thicknessAxis}
              // Another orientation means other faces and ends, so they start over.
              onChange={(event) => {
                const next = newBoard(board.id, event.target.value as Axis);
                change({ ...next, name: board.name, material: board.material });
              }}
            >
              {AXES.map((axis) => (
                <option key={axis} value={axis}>
                  {t(locale, `custom.orientation.${axis}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field col-span-2">
            {t(locale, 'custom.grain')}
            <select
              className="input w-full"
              value={board.grainAxis}
              onChange={(event) => change({ ...board, grainAxis: event.target.value as Axis })}
            >
              {AXES.filter((axis) => axis !== board.thicknessAxis).map((axis) => (
                <option key={axis} value={axis}>
                  {t(locale, `custom.axis.${axis}`)}
                </option>
              ))}
            </select>
          </label>

          {!board.outline && (
          <fieldset className="col-span-2 flex flex-wrap gap-3">
            <legend className="muted mb-1">{t(locale, 'design.banded')}</legend>
            {AXES.filter((axis) => axis !== board.thicknessAxis).flatMap((axis) =>
              (['min', 'max'] as const).map((side) => {
                const face: Face = `${side === 'min' ? '-' : '+'}${axis}`;
                return (
                  <label key={face} className="check">
                    <input
                      type="checkbox"
                      checked={board.banded.includes(face)}
                      onChange={(event) =>
                        change({
                          ...board,
                          banded: event.target.checked
                            ? [...board.banded, face]
                            : board.banded.filter((f) => f !== face),
                        })
                      }
                    />
                    {faceName(axis, side)}
                  </label>
                );
              }),
            )}
          </fieldset>
          )}

          {AXES.map((axis) => {
            const placing = board.axes[axis];
            return 'at' in placing ? (
              <div key={axis} className="col-span-2 grid grid-cols-2 gap-3">
                {refFields(
                  axis,
                  'at',
                  `${t(locale, `custom.axis.${axis}`)}, ${t(locale, 'custom.position')}`,
                  placing.at,
                  (at) => setPlacing(axis, { ...placing, at }),
                )}
                <label className="field col-span-2">
                  {t(locale, 'custom.grow')}
                  <select
                    className="input w-full"
                    value={placing.grow}
                    onChange={(event) =>
                      setPlacing(axis, {
                        ...placing,
                        grow: event.target.value as 'plus' | 'minus',
                      })
                    }
                  >
                    <option value="plus">{t(locale, `custom.grow.${axis}.plus`)}</option>
                    <option value="minus">{t(locale, `custom.grow.${axis}.minus`)}</option>
                  </select>
                </label>
              </div>
            ) : (
              <div key={axis} className="col-span-2 grid grid-cols-2 gap-3">
                {endFields(axis, placing, 'from')}
                {endFields(axis, placing, 'to')}
              </div>
            );
          })}

          <RotateForm
            locale={locale}
            params={params}
            boards={boards}
            board={board}
            onChange={(next) => onChange({ ...box, boards: next })}
          />

          <ShapeForm
            locale={locale}
            board={board}
            rect={buildCustom(params, boards).rects.get(board.id)}
            onChange={change}
          />

          <button
            type="button"
            className="btn"
            onClick={() => add({ ...board, id: crypto.randomUUID() })}
          >
            {t(locale, 'custom.duplicate')}
          </button>
          <button
            type="button"
            className="btn text-red-700"
            onClick={() => {
              onChange({ ...box, boards: removeBoard(params, boards, board.id) });
              onSelect(null);
            }}
          >
            {t(locale, 'custom.remove')}
          </button>
        </fieldset>
      )}
    </>
  );
}
