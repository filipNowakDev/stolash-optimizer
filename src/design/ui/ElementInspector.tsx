// Everything about the one element that is picked. Box-wide settings are elsewhere.
import type { ReactNode } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { CustomBox } from '../core/box';
import { shelfStack } from '../core/stack';
import { PATTERNS, PLAIN_MILLING, type Pattern } from '../core/finish';
import { MillingFields } from './MillingFields';
import { hingeOf, type Axis, type Board, type Face, type MaterialSlot } from '../core/cabinet';
import { withFront } from '../core/fronts';
import { surfacesOf } from './batch';
import { FrontFields } from './FrontFields';
import { HingeFields } from './HingeFields';
import { namesFor } from './names';
import { deleteBoard, setRemovable } from '../core/compartments';
import {
  atBox,
  atFace,
  AXES,
  buildCustom,
  isLength,
  newBoard,
  type CustomBoard,
  type End,
  type Placing,
  type Ref,
  type Side,
} from '../core/custom';
import { boardLabels } from './labels';
import { NumberInput } from './NumberInput';
import { RotateForm } from './RotateForm';
import { ShapeForm } from './ShapeForm';

const SLOTS: MaterialSlot[] = ['carcass', 'front', 'back'];

const refValue = (ref: Ref) =>
  ref.to === null ? (ref.stack ? 'stack' : `box:${ref.at}`) : `${ref.side}:${ref.to}`;

const parseRef = (value: string): Ref => {
  const at = value.indexOf(':');
  const [kind, rest] = [value.slice(0, at), value.slice(at + 1)];
  return kind === 'box' ? atBox(Number(rest)) : atFace(rest, kind as Side);
};

function Section({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="border-t border-slate-200 pt-3">
      <summary className="cursor-pointer text-sm font-semibold">{title}</summary>
      <div className="mt-3 grid grid-cols-2 items-start gap-3">{children}</div>
    </details>
  );
}

interface Props {
  locale: Locale;
  box: CustomBox;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (box: CustomBox) => void;
}

export function ElementInspector({ locale, box, selected, onSelect, onChange }: Props) {
  const { params, boards } = box;
  const labels = boardLabels(locale, boards);
  const board = boards.find((b) => b.id === selected);
  if (!board) return <p className="muted">{t(locale, 'panel.nothing')}</p>;
  const words = namesFor(locale, '', box.finish, surfacesOf(box));
  const { materials } = words;
  const isFront = ['door', 'drawerFront', 'blind'].includes(board.role);
  const made =
    words.override?.({
      ...(board as unknown as Board),
      surface: box.fronts?.[board.id]?.surface,
    })?.material ?? materials[board.material];
  if (board.hardware)
    return (
      <>
        <p className="font-semibold">{labels.get(board.id)}</p>
        <p className="muted">{t(locale, 'panel.hardware')}</p>
      </>
    );

  const change = (next: CustomBoard) =>
    onChange({ ...box, boards: boards.map((b) => (b.id === next.id ? next : b)) });

  const faceName = (axis: Axis, side: Side) => t(locale, `custom.face.${axis}.${side}`);
  const percent = (at: number) => `${formatNumber(locale, at * 100, 1)}%`;

  /** What a face can be measured from, on one axis. */
  const options = (axis: Axis, current: Ref) => {
    const places = [0, 0.5, 1];
    if (current.to === null && !places.includes(current.at)) places.push(current.at);
    return (
      <>
        {current.to === null && current.stack && (
          <option value="stack">{t(locale, 'custom.stacked')}</option>
        )}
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

  return (
    <div key={board.id} className="flex flex-col gap-3">
      <p className="font-semibold">{labels.get(board.id)}</p>
      <Section title={t(locale, 'panel.element')} open>
          <label className="field col-span-2">
            {t(locale, 'custom.name')}
            <input
              className="input w-full"
              placeholder={t(locale, `design.role.${board.role}`)}
              value={board.name ?? ''}
              onChange={(event) => change({ ...board, name: event.target.value })}
            />
          </label>
          <label className="field col-span-2">
            {t(locale, 'panel.materialGroup')}
            <select
              className="input w-full"
              value={board.material}
              onChange={(event) =>
                change({ ...board, material: event.target.value as MaterialSlot })
              }
            >
              {SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {t(locale, `panel.group.${slot}`)}
                  {/* What that group is made of, where it has been chosen. */}
                  {materials[slot] !== t(locale, `design.material.${slot}`) &&
                    `: ${materials[slot]}`}
                </option>
              ))}
            </select>
          </label>
          <p className="col-span-2 text-sm">
            <span className="font-semibold">{t(locale, 'panel.madeOf')}</span> {made}
          </p>
          {isFront && !board.hardware && (
            <fieldset className="col-span-2 flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">{t(locale, 'panel.ownFront')}</legend>
              <FrontFields
                locale={locale}
                name={labels.get(board.id)!}
                options={box.fronts?.[board.id]}
                drawer={board.role === 'drawerFront'}
                onChange={(part) => {
                  const { fronts: _, ...plain } = box;
                  const fronts = withFront(box.fronts, board.id, part);
                  onChange(fronts ? { ...plain, fronts } : plain);
                }}
              />
            </fieldset>
          )}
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
      </Section>

      {board.thicknessAxis === 'y' && !board.drawer && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!board.removable}
            onChange={(event) => change(setRemovable(board, event.target.checked, params))}
          />
          {t(locale, 'panel.removable')}
        </label>
      )}

      {['door', 'drawerFront', 'blind'].includes(board.role) && !board.hardware && (
        <>
          <label className="field">
            {t(locale, 'panel.milling')}
            <select
              className="input w-full"
              value={board.milling?.pattern ?? ''}
              onChange={(event) => {
                const { milling, ...plain } = board;
                const pattern = event.target.value as Pattern | '';
                change(
                  pattern ? { ...plain, milling: { ...PLAIN_MILLING, ...milling, pattern } } : plain,
                );
              }}
            >
              <option value="">{t(locale, 'panel.milling.box')}</option>
              {PATTERNS.map((pattern) => (
                <option key={pattern} value={pattern}>
                  {t(locale, `finish.pattern.${pattern}`)}
                </option>
              ))}
            </select>
          </label>
          {board.milling && board.milling.pattern !== 'smooth' && (
            <MillingFields
              locale={locale}
              prefix={t(locale, 'panel.milling')}
              value={board.milling}
              onChange={(part) => change({ ...board, milling: { ...board.milling!, ...part } })}
            />
          )}
        </>
      )}

      {board.role === 'door' && (
        <label className="field">
          {t(locale, 'panel.hinge')}
          <select
            className="input w-full"
            value={board.hinge ?? ''}
            onChange={(event) => {
              // A side chosen by hand means ordinary hinges on the cabinet.
              const { hinge: _, onFixed: __, ...plain } = board;
              const hinge = event.target.value as 'left' | 'right' | '';
              change(hinge ? { ...plain, hinge } : plain);
            }}
          >
            <option value="">
              {t(locale, 'panel.hinge.auto', {
                side: t(
                  locale,
                  `panel.hinge.${hingeOf(
                    { ...buildCustom(params, boards).boards.find((b) => b.id === board.id)!, hinge: undefined },
                    params.W,
                  )}`,
                ),
              })}
            </option>
            <option value="left">{t(locale, 'panel.hinge.left')}</option>
            <option value="right">{t(locale, 'panel.hinge.right')}</option>
          </select>
        </label>
      )}

      {board.role === 'door' && !board.onFixed && (
        <HingeFields
          locale={locale}
          board={board}
          built={buildCustom(params, boards).boards}
          width={params.W}
          change={change}
        />
      )}

      <Section title={t(locale, 'panel.placement')} open>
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
      </Section>

      <Section title={t(locale, 'rotate.title')} open={!!board.tilt}>
        <RotateForm
          locale={locale}
          params={params}
          boards={boards}
          board={board}
          onChange={(next) => onChange({ ...box, boards: next })}
        />
      </Section>

      <Section title={t(locale, 'shape.title')} open={!!board.outline}>
        <ShapeForm
          locale={locale}
          board={board}
          rect={buildCustom(params, boards).rects.get(board.id)}
          onChange={change}
        />
      </Section>

      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          className="btn"
          onClick={() => {
            // A copy stands on its own, even when made from a drawer board.
            const { drawer: _, ...copy } = board;
            // Nor does it take a place among stacked shelves.
            if (shelfStack(board)) {
              const at = buildCustom(params, boards).rects.get(board.id)!.y[0];
              copy.axes = { ...copy.axes, y: { at: atBox(0, at), grow: 'plus' } };
            }
            const id = crypto.randomUUID();
            onChange({ ...box, boards: [...boards, { ...copy, id }] });
            onSelect(id);
          }}
        >
          {t(locale, 'custom.duplicate')}
        </button>
        <button
          type="button"
          className="btn text-red-700"
          onClick={() => {
            onSelect(null);
            onChange({ ...box, boards: deleteBoard(params, boards, board.id) });
          }}
        >
          {t(locale, 'custom.remove')}
        </button>
      </div>
    </div>
  );
}
