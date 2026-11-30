// The second design step: boxes put side by side and on top of each other.
import { handleBoards } from '../core/fronts';
import { surfacesOf } from './batch';
import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Part } from '../../core/types';
import { t, type Locale, type MessageId } from '../../i18n';
import type { LibraryStore } from '../../store/LibraryStore';
import { formatNumber } from '../../ui/format';
import { hingeOf } from '../core/cabinet';
import {
  addBox,
  addParameter,
  boxOverlaps,
  changeParameter,
  drop,
  dropOnPlan,
  placedBoards,
  removeBox,
  removeParameter,
  resolve,
  setAngle,
  type Composition,
} from '../core/composition';
import { paint } from '../core/finish';
import { plinthBoards, plinthFinish, tuckLegs } from '../core/plinth';
import { grainLocks, toParts } from '../core/toParts';
import { AddBoxDialog } from './AddBoxDialog';
import { SCROLLS_WIDE } from './columnClasses';
import { Elevation } from './Elevation';
import type { History } from './useHistory';
import { useDefaults } from './defaultsContext';
import { CutPlanTable } from './CutPlanTable';
import { frontCuts, hardwareRows, withStock } from './hardware';
import { HardwareTable } from './HardwareTable';
import { namesFor } from './names';
import { NumberInput } from './NumberInput';
import { PlanView } from './PlanView';
import { PlacedBoxPanel } from './PlacedBoxPanel';
import { PlinthSettings } from './PlinthSettings';
import { VIEW_HEIGHT } from './viewHeight';
import { Viewer3D } from './Viewer3D';

// Loaded when asked for: only printing needs it.
const CompositionDrawings = lazy(() => import('./drawings/CompositionDrawings'));

interface Props {
  locale: Locale;
  library: LibraryStore;
  composition: Composition;
  onChange: (composition: Composition) => void;
  /** Opens a placed box in the designer. */
  onEdit: (id: string) => void;
  onMakeCutLists: (parts: Part[], grainLock: Record<string, boolean>) => void;
  /** The saved compositions, shown over the settings of this one. */
  list: ReactNode;
  /** Kept above this view, so that it outlasts a visit to a box's design. */
  history: History;
  /** Looking only: nothing here can change the composition. */
  readOnly?: boolean;
  /** More buttons, with the ones that make the cut lists and the drawings. */
  actions?: ReactNode;
}

export function CompositionView(props: Props) {
  const { locale, library, composition, onChange, readOnly = false } = props;
  const [selected, setSelected] = useState<string | null>(null);
  const [hideFronts, setHideFronts] = useState(false);
  const [from, setFrom] = useState<'front' | 'top'>('front');
  const [drawing, setDrawing] = useState(false);
  const defaults = useDefaults();
  const closeDrawings = useCallback(() => setDrawing(false), []);

  const resolved = useMemo(() => resolve(composition), [composition]);
  // A box without a name goes by its number.
  const names = new Map(
    resolved.map((r, i) => [r.placed.id, r.box.name.trim() || t(locale, 'compose.box', { n: i + 1 })]),
  );
  const clashes = boxOverlaps(resolved);
  const clashing = new Set(clashes.flat());
  const invalid = resolved.filter((r) => !r.valid);
  const current = resolved.find((r) => r.placed.id === selected);

  const plinth = useMemo(() => plinthBoards(composition, resolved), [composition, resolved]);
  // Legs as they will really be screwed on, clear of the plinth.
  const drawn = useMemo(() => tuckLegs(composition, resolved), [composition, resolved]);
  const shown = useMemo(
    () => [
      ...placedBoards(
        drawn.map((r) => ({
          ...r,
          // Hinge sides are settled box by box, before the boards are moved apart.
          boards: r.boards
            .filter(
              (b) => !(hideFronts && b.material === 'front' && !['blind', 'endPanel'].includes(b.role)),
            )
            .map((b) => (b.role === 'door' ? { ...b, hinge: hingeOf(b, r.box.params.W) } : b)),
        })),
      ),
      ...paint(plinth, plinthFinish(resolved)),
      // Handles go with their boxes, turned or not.
      ...placedBoards(drawn.map((r) => ({ ...r, boards: handleBoards(r.boards, r.box.params.W) }))),
    ],
    [drawn, hideFronts, plinth, resolved],
  );
  const highlighted = useMemo(
    () => (selected ? shown.filter((b) => b.id.startsWith(`${selected}:`)).map((b) => b.id) : []),
    [shown, selected],
  );

  const perBox = resolved.map((r) => {
    const words = namesFor(locale, names.get(r.placed.id)!, r.box.finish, surfacesOf(r.box));
    return { words, parts: toParts(r.boards, words) };
  });
  // The plinth belongs to the composition, not to any one box.
  if (plinth.length > 0) {
    const own = composition.plinth?.surface;
    const words = namesFor(locale, composition.name, plinthFinish(resolved), own ? [own] : []);
    perBox.push({ words, parts: toParts(plinth, words) });
  }
  const parts = perBox.flatMap((b) => b.parts);
  // Box by box, so that one's doors never meet another's drawers.
  const shopping = withStock(
    locale,
    resolved.flatMap((r) => hardwareRows(locale, r.boards, r.box.params.W, defaults.joint)),
    resolved.flatMap((r) => frontCuts(locale, r.boards, names.get(r.placed.id)!)),
  );
  const hardware = shopping.rows;

  const duplicate = () => {
    const id = crypto.randomUUID();
    const next = addBox(composition, current!.placed.box, id, current!.placed.sourceId);
    const { links, angle = 0 } = current!.placed;
    onChange(
      setAngle(
        { ...next, boxes: next.boxes.map((p) => (p.id === id ? { ...p, links: { ...links } } : p)) },
        id,
        angle,
      ),
    );
    setSelected(id);
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] xl:grid-rows-none xl:grid-cols-[19rem_minmax(0,1fr)_21rem] print:hidden">
      <div className={`flex flex-col gap-6 ${SCROLLS_WIDE}`}>
        {props.list}
        <section className="card" aria-label={t(locale, 'compose.title')}>
          <h2 className="font-semibold">{t(locale, 'compose.title')}</h2>
          {readOnly ? (
            <p className="font-medium">{composition.name.trim() || t(locale, 'nav.compose')}</p>
          ) : (
            <label className="field">
              {t(locale, 'compose.name')}
              <input
                className="input w-full"
                value={composition.name}
                onChange={(event) => onChange({ ...composition, name: event.target.value })}
              />
            </label>
          )}
          {!readOnly && (
            <AddBoxDialog
              locale={locale}
              library={library}
              onAdd={(box, sourceId) => {
                const id = crypto.randomUUID();
                onChange(addBox(composition, box, id, sourceId));
                setSelected(id);
              }}
            />
          )}
          {composition.boxes.length === 0 ? (
            <p className="muted">{t(locale, 'compose.empty')}</p>
          ) : (
            <ul aria-label={t(locale, 'compose.boxes')} className="max-h-64 overflow-y-auto">
              {resolved.map((r) => (
                <li key={r.placed.id}>
                  <button
                    type="button"
                    aria-pressed={r.placed.id === selected}
                    className="w-full cursor-pointer truncate rounded px-2 py-1 text-left text-sm aria-pressed:bg-indigo-50 aria-pressed:font-semibold aria-pressed:text-indigo-700"
                    onClick={() => setSelected(r.placed.id)}
                  >
                    {names.get(r.placed.id)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!readOnly && composition.boxes.length > 0 && (
            <button
              type="button"
              className="btn text-red-700"
              onClick={() => {
                if (!window.confirm(t(locale, 'compose.confirmClear'))) return;
                setSelected(null);
                onChange({ ...composition, boxes: [], parameters: [] });
              }}
            >
              {t(locale, 'compose.clear')}
            </button>
          )}
        </section>

        {!readOnly && (
          <section className="card" aria-label={t(locale, 'compose.parameters')}>
            <h2 className="font-semibold">{t(locale, 'compose.parameters')}</h2>
            <p className="muted">{t(locale, 'compose.parametersHint')}</p>
            {composition.parameters.map((parameter, i) => (
              <div key={parameter.id} className="grid grid-cols-[1fr_5.5rem_auto] items-end gap-2">
                <label className="field">
                  {t(locale, 'compose.parameterName', { n: i + 1 })}
                  <input
                    className="input w-full"
                    value={parameter.name}
                    onChange={(event) =>
                      onChange(changeParameter(composition, parameter.id, { name: event.target.value }))
                    }
                  />
                </label>
                <NumberInput
                  locale={locale}
                  label={t(locale, 'compose.parameterValue', { n: i + 1 })}
                  value={parameter.value}
                  onChange={(value) =>
                    onChange(changeParameter(composition, parameter.id, { value }))
                  }
                />
                <button
                  type="button"
                  className="btn"
                  aria-label={t(locale, 'compose.deleteParameter', { name: parameter.name })}
                  onClick={() => onChange(removeParameter(composition, parameter.id))}
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn"
              onClick={() =>
                onChange(
                  addParameter(
                    composition,
                    crypto.randomUUID(),
                    composition.parameters.length === 0
                      ? t(locale, 'design.D')
                      : t(locale, 'compose.parameter', { n: composition.parameters.length + 1 }),
                    current?.box.params.D ?? 560,
                  ),
                )
              }
            >
              {t(locale, 'compose.addParameter')}
            </button>
          </section>
        )}

        {!readOnly && (
          <PlinthSettings
            locale={locale}
            composition={composition}
            resolved={resolved}
            onChange={onChange}
          />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-6 lg:row-span-2 xl:row-span-1">
        <section className="card">
          <div className="flex flex-wrap items-center gap-3">
            {(['front', 'top'] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === from}
                className="btn aria-pressed:border-indigo-500 aria-pressed:bg-indigo-50"
                onClick={() => setFrom(id)}
              >
                {t(locale, `sketch.${id}`)}
              </button>
            ))}
            {!readOnly && <span className="muted">{t(locale, 'compose.hint')}</span>}
            {!readOnly && (
              <div className="ml-auto flex gap-2">
                <button
                  type="button"
                  className="btn"
                  disabled={!props.history.canUndo}
                  onClick={props.history.undo}
                >
                  {t(locale, 'history.undo')}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={!props.history.canRedo}
                  onClick={props.history.redo}
                >
                  {t(locale, 'history.redo')}
                </button>
              </div>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={hideFronts}
                onChange={(event) => setHideFronts(event.target.checked)}
              />
              {t(locale, 'design.hideFronts')}
            </label>
          </div>
          {from === 'front' ? (
            <Elevation
              locale={locale}
              composition={composition}
              resolved={drawn}
              names={names}
              selected={selected}
              clashing={clashing}
              hideFronts={hideFronts}
              plinth={composition.plinth?.sides.includes('front') ? paint(plinth, plinthFinish(resolved)) : []}
              readOnly={readOnly}
              onSelect={setSelected}
              onDrop={(id, x, y, snap) => onChange(drop(composition, id, x, y, snap))}
            />
          ) : (
            <PlanView
              locale={locale}
              composition={composition}
              resolved={resolved}
              names={names}
              selected={selected}
              clashing={clashing}
              plinth={paint(plinth, plinthFinish(resolved))}
              readOnly={readOnly}
              onSelect={setSelected}
              onDrop={(id, x, z, snap) => onChange(dropOnPlan(composition, id, x, z, snap))}
            />
          )}
          {clashes.length > 0 && (
            <p className="text-sm text-red-700">
              {t(locale, 'compose.overlap')}{' '}
              {clashes.map(([a, b]) => `${names.get(a)} / ${names.get(b)}`).join('; ')}
            </p>
          )}
          {invalid.length > 0 && (
            <p role="alert" className="text-sm text-red-700">
              {t(locale, 'compose.invalid')}{' '}
              {invalid.map((r) => names.get(r.placed.id)).join(', ')}
            </p>
          )}
        </section>

        <Viewer3D
          locale={locale}
          boards={shown}
          selected={highlighted}
          frame={composition.boxes.map((b) => b.id).join()}
          height={VIEW_HEIGHT}
          id="model-composition"
        />

        <section className="card">
          <div className="max-h-96 overflow-auto">
            <table className="data w-full">
              <thead>
                <tr>
                  {(['name', 'material', 'thickness', 'length', 'width', 'quantity'] as const).map(
                    (role) => (
                      <th key={role}>{t(locale, `role.${role}`)}</th>
                    ),
                  )}
                  <th>{t(locale, 'design.banded')}</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((part, i) => (
                  // Two boxes of one name give rows that look alike.
                  <tr key={i}>
                    <td>{part.name}</td>
                    <td>{part.material}</td>
                    <td>{formatNumber(locale, part.thickness!)}</td>
                    <td>{formatNumber(locale, part.length)}</td>
                    <td>{formatNumber(locale, part.width)}</td>
                    <td>{part.quantity}</td>
                    <td>
                      {Object.keys(part.edges)
                        .map((edge) => t(locale, `edge.${edge}` as MessageId))
                        .join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hardware.length > 0 && (
            <>
              <h3 className="font-semibold">{t(locale, 'design.hardware')}</h3>
              <HardwareTable locale={locale} rows={hardware} />
              <CutPlanTable locale={locale} plan={shopping.plan} />
            </>
          )}
          <button
            type="button"
            className="btn btn-primary self-start"
            disabled={parts.length === 0 || invalid.length > 0}
            onClick={() =>
              props.onMakeCutLists(
                parts.map(({ boardIds: _, shape: __, ...part }) => part),
                Object.assign({}, ...perBox.map((b) => grainLocks(b.words))),
              )
            }
          >
            {t(locale, 'design.make')}
          </button>
          <button
            type="button"
            className="btn self-start"
            disabled={parts.length === 0 || invalid.length > 0}
            onClick={() => setDrawing(true)}
          >
            {t(locale, 'drawings.open')}
          </button>
          {props.actions}
          {drawing && (
            <Suspense fallback={<p className="muted">…</p>}>
              <CompositionDrawings
                locale={locale}
                compositions={[
                  { composition, title: composition.name.trim() || t(locale, 'nav.compose') },
                ]}
                onClose={closeDrawings}
              />
            </Suspense>
          )}
        </section>
      </div>

      <section
        className="card lg:col-start-1 xl:sticky xl:top-4 xl:col-start-auto xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto xl:overscroll-contain"
        aria-label={t(locale, 'compose.selected')}
      >
        <h2 className="font-semibold">{t(locale, 'compose.selected')}</h2>
        {current && readOnly ? (
          <>
            <p className="font-medium">{names.get(current.placed.id)}</p>
            <p className="muted">
              {t(locale, 'shared.size', {
                w: formatNumber(locale, current.size.x),
                h: formatNumber(locale, current.size.y),
                d: formatNumber(locale, current.size.z),
              })}
            </p>
          </>
        ) : current ? (
          <>
            <PlacedBoxPanel
              key={current.placed.id}
              locale={locale}
              composition={composition}
              resolved={current}
              names={names}
              onChange={onChange}
            />
            <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3">
              <button type="button" className="btn" onClick={() => props.onEdit(current.placed.id)}>
                {t(locale, 'compose.edit')}
              </button>
              <button type="button" className="btn" onClick={duplicate}>
                {t(locale, 'custom.duplicate')}
              </button>
              <button
                type="button"
                className="btn text-red-700"
                onClick={() => {
                  setSelected(null);
                  onChange(removeBox(composition, current.placed.id));
                }}
              >
                {t(locale, 'compose.remove')}
              </button>
            </div>
          </>
        ) : (
          <p className="muted">{t(locale, 'compose.nothing')}</p>
        )}
      </section>
    </div>
  );
}
