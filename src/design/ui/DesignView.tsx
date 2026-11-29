import { useMemo, useRef, useState, lazy, Suspense, useCallback } from 'react';

// Loaded when asked for: only printing needs it.
const DrawingsView = lazy(() => import('./drawings/DrawingsView'));
import { handleBoards } from '../core/fronts';
import { outfitted } from '../core/panels';
import { PanelSettings } from './PanelSettings';
import { FrontSettings } from './FrontSettings';
import { surfacesOf } from './batch';
import { tooDeep } from '../core/tooDeep';
import { drawerRooms } from '../core/drawerRoom';
import { paint } from '../core/finish';
import { FinishSettings } from './FinishSettings';
import type { Part } from '../../core/types';
import { t, type Locale, type MessageId } from '../../i18n';
import type { LibraryStore } from '../../store/LibraryStore';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import { CarcassForm, type Drafts } from './CarcassForm';
import { SCROLLS, SCROLLS_WIDE } from './columnClasses';
import { BackSettings } from './BackSettings';
import { BoxSettings } from './BoxSettings';
import { ElementInspector } from './ElementInspector';
import { ElementList } from './ElementList';
import { boardLabels } from './labels';
import { useDefaults } from './defaultsContext';
import { CutPlanTable } from './CutPlanTable';
import { frontCuts, hardwareRows, withStock } from './hardware';
import { HardwareTable } from './HardwareTable';
import { namesFor } from './names';
import { toCustom, type Box } from '../core/box';
import { buildCabinet, hingeOf, type Board } from '../core/cabinet';
import { buildCustom, overlaps } from '../core/custom';
import { grainLocks, toParts } from '../core/toParts';
import type { Batch } from './batch';
import { legsOf } from '../core/legs';
import { backOf } from '../core/back';
import { doorsOverInner } from '../core/openings';
import { Library } from './Library';
import { useHistory } from './useHistory';
import { ShapeDrawings } from './ShapeDrawings';
import { Sketch } from './Sketch';
import { VIEW_HEIGHT } from './viewHeight';
import { Viewer3D } from './Viewer3D';

interface Props {
  locale: Locale;
  library: LibraryStore;
  box: Box;
  onChange: (box: Box) => void;
  onMakeMany: (batches: Batch[]) => void;
  onMakeCutLists: (parts: Part[], grainLock: Record<string, boolean>) => void;
  /** Set when the box belongs to a composition rather than to the library. */
  placed?: { project?: string; onDone: () => void };
}

export function DesignView({ locale, library, box, onChange, onMakeCutLists, onMakeMany, placed }: Props) {
  const [drafts, setDrafts] = useState<Drafts>({});
  const defaults = useDefaults();
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [selectedBoard, setSelectedBoard] = useState<string | null>(null);
  const [hideFronts, setHideFronts] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const closeDrawings = useCallback(() => setDrawing(false), []);

  const carcass = useMemo(
    () => (box.template === 'carcass' ? buildCabinet(box.params) : null),
    [box],
  );
  const custom = useMemo(
    () => (box.template === 'custom' ? buildCustom(box.params, box.boards) : null),
    [box],
  );
  // An invalid carcass keeps the last one that could be built on screen. A custom box
  // shows the boards that can be worked out.
  const lastBoards = useRef<Board[]>([]);
  lastBoards.current = custom?.boards ?? carcass?.boards ?? lastBoards.current;
  const built = lastBoards.current;
  const boards = useMemo(
    () => outfitted(built, box),
    [built, box.handles, box.fronts, box.panels, box.params],
  );

  // A carcass field holding text that is not a number blocks the cut lists too.
  const unread = !!carcass && Object.values(drafts).some((text) => parseInput(text) === null);
  const valid = (custom ? custom.errors.length === 0 : !!carcass?.boards) && !unread;
  const names = namesFor(locale, box.name, box.finish, surfacesOf(box));
  const parts = toParts(boards, names);
  const selectedKey = (
    (selectedRow !== null && parts[selectedRow]?.boardIds) ||
    (selectedBoard ? [selectedBoard] : [])
  ).join();
  const selected = useMemo(() => (selectedKey ? selectedKey.split(',') : []), [selectedKey]);
  const boxWidth = box.params.W;
  const legHeight = box.params.legs;
  const boxDepth = box.params.D;
  const base = box.params.base;
  const plinthSetback = box.params.plinthSetback;
  const legs = useMemo(
    () => legsOf({ W: boxWidth, D: boxDepth, legs: legHeight, base, plinthSetback }),
    [boxWidth, boxDepth, legHeight, base, plinthSetback],
  );
  const shown = useMemo(
    () =>
      paint([...boards, ...legs, ...handleBoards(boards, boxWidth)], box.finish)
        // A blind front is fixed: it stays when the doors are out of the way.
        .filter(
          (board) =>
            !(hideFronts && board.material === 'front' && !['blind', 'endPanel'].includes(board.role)),
        )
        .map((board) =>
          board.role === 'door' ? { ...board, hinge: hingeOf(board, boxWidth) } : board,
        ),
    [boards, legs, hideFronts, boxWidth, box.finish],
  );

  const labels = box.template === 'custom' ? boardLabels(locale, box.boards) : null;
  const clashes = custom ? overlaps(custom.boards) : [];
  const zeroHinged = doorsOverInner(boards).length;
  const rooms = drawerRooms(boards);
  const made = paint([...boards, ...legs], box.finish);
  const shopping = withStock(
    locale,
    hardwareRows(locale, made, boxWidth, defaults.joint),
    frontCuts(locale, made, box.name.trim() || t(locale, 'sources.box')),
  );
  const hardware = shopping.rows;
  const milling =
    box.template === 'custom'
      ? backOf(box.params, box.boards)
      : box.params.back === 'groove'
        ? { style: 'groove' as const, offset: box.params.grooveOffset, depth: box.params.grooveDepth }
        : box.params.back === 'rebate'
          ? { style: 'rebate' as const, width: box.params.rebateWidth }
          : null;
  const previewHeight = custom ? VIEW_HEIGHT : 'h-[28rem]';

  const history = useHistory(box, (next) => {
    // Typed text would otherwise stand in for the restored values.
    setDrafts({});
    onChange(next);
  });
  const edit = (next: Box, merge?: boolean) => {
    history.record(merge);
    onChange(next);
  };

  const tools = (
    <>
      <button type="button" className="btn" disabled={!history.canUndo} onClick={history.undo}>
        {t(locale, 'history.undo')}
      </button>
      <button type="button" className="btn" disabled={!history.canRedo} onClick={history.redo}>
        {t(locale, 'history.redo')}
      </button>
    </>
  );

  const pick = (id: string | null) => {
    setSelectedBoard(id);
    setSelectedRow(null);
  };

  /** Another design took the editor over. */
  const takeOver = (next: Box) => {
    // Text typed for the box being left does not carry over.
    setDrafts({});
    setSelectedRow(null);
    setSelectedBoard(null);
    lastBoards.current = [];
    onChange(next);
  };

  return (
    // Left: the box as a whole. Middle: what it looks like. Right: the element picked.
    <div
      className={`grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] print:block ${custom ? 'lg:grid-rows-[auto_1fr] xl:grid-cols-[19rem_minmax(0,1fr)_21rem] xl:grid-rows-none' : ''}`}
    >
      <div className={`flex flex-col gap-6 print:hidden ${custom ? SCROLLS_WIDE : SCROLLS}`}>
        {placed ? (
          <section className="card border-indigo-300 bg-indigo-50">
            <p className="text-sm">{t(locale, 'compose.editing')}</p>
            <button type="button" className="btn btn-primary" onClick={placed.onDone}>
              {t(locale, 'compose.done')}
            </button>
          </section>
        ) : (
          <Library
            onMakeMany={onMakeMany}
            locale={locale}
            library={library}
            box={box}
            valid={valid}
            onChange={onChange}
            onOpen={takeOver}
          />
        )}
        <section className="card" aria-label={t(locale, 'panel.box')}>
          <h2 className="font-semibold">{t(locale, 'panel.box')}</h2>
          {box.template === 'carcass' ? (
            <>
              <CarcassForm
                key={box.id}
                locale={locale}
                params={box.params}
                errors={carcass!.errors}
                drafts={drafts}
                onDrafts={setDrafts}
                onChange={(params) => edit({ ...box, params })}
              />
              <button
                type="button"
                className="btn"
                disabled={!valid}
                // A new id, so that saving leaves the saved carcass as it is.
                onClick={() => takeOver(toCustom(box, crypto.randomUUID()))}
              >
                {t(locale, 'custom.convert')}
              </button>
              <p className="muted">{t(locale, 'custom.convertHint')}</p>
            </>
          ) : (
            <>
              <BoxSettings
                key={box.id}
                locale={locale}
                box={box}
                errors={custom!.errors}
                onChange={edit}
              />
              <BackSettings key={`back:${box.id}`} locale={locale} box={box} onChange={edit} />
            </>
          )}
          <FinishSettings
            key={`finish:${box.id}`}
            locale={locale}
            finish={box.finish}
            thickness={{ body: box.params.T, front: box.params.Tf, drawer: box.params.Td || box.params.T }}
            drawers={box.template === 'custom'}
            onThickness={(slot, value) => {
              // Text typed for the old thickness would otherwise stand.
              setDrafts({});
              const field = { body: 'T', front: 'Tf', drawer: 'Td' }[slot];
              edit({ ...box, params: { ...box.params, [field]: value } } as Box);
            }}
            onChange={(finish, resize) => {
              const { finish: _, ...plain } = box;
              let next = (finish ? { ...plain, finish } : plain) as Box;
              if (resize) {
                setDrafts({});
                const field = { body: 'T', front: 'Tf', drawer: 'Td' }[resize.slot];
                next = { ...next, params: { ...next.params, [field]: resize.value } } as Box;
              }
              edit(next);
            }}
          />
          <PanelSettings
            key={`panels:${box.id}`}
            locale={locale}
            panels={box.panels}
            thickness={box.params.Tf}
            onChange={(panels) => {
              const { panels: _, ...plain } = box;
              edit((panels ? { ...plain, panels } : plain) as Box);
            }}
          />
          <FrontSettings
            key={`fronts:${box.id}`}
            locale={locale}
            boards={built}
            single={box.template !== 'custom'}
            handles={box.handles}
            fronts={box.fronts}
            onChange={({ handles, fronts }) => {
              const { handles: _, fronts: __, ...plain } = box;
              const used = handles?.door || handles?.drawer;
              edit({ ...plain, ...(used && { handles }), ...(fronts && { fronts }) } as Box);
            }}
          />
        </section>
        {box.template === 'custom' && (
          <section className="card" aria-label={t(locale, 'panel.elements')}>
            <h2 className="font-semibold">{t(locale, 'panel.elements')}</h2>
            <ElementList
              key={box.id}
              locale={locale}
              box={box}
              errors={custom!.errors}
              selected={selectedBoard}
              onSelect={pick}
              onChange={edit}
            />
          </section>
        )}
      </div>

      <div className={`flex min-w-0 flex-col gap-6 ${custom ? 'lg:row-span-2 xl:row-span-1' : ''}`}>
        {box.template === 'custom' && (
          <section className="card print:hidden">
            <Sketch
              locale={locale}
              box={box}
              tools={tools}
              hideFronts={hideFronts}
              onHideFronts={setHideFronts}
              labels={labels!}
              selected={selectedBoard}
              onSelect={pick}
              onChange={edit}
            />
          </section>
        )}

        <Viewer3D
          locale={locale}
          boards={shown}
          selected={selected}
          frame={box.id}
          height={previewHeight}
          id="model"
        >
          {/* A custom box has these on its drawing board, and they cover both views. */}
          {!custom && <div className="flex gap-2">{tools}</div>}
          {!custom && (
            <label className="check">
              <input
                type="checkbox"
                checked={hideFronts}
                onChange={(event) => setHideFronts(event.target.checked)}
              />
              {t(locale, 'design.hideFronts')}
            </label>
          )}
        </Viewer3D>

        <section className="card print:hidden">
          <div className="overflow-x-auto">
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
                  <tr key={`${part.boardIds[0]}:${part.name}`} className={i === selectedRow ? 'font-semibold' : ''}>
                    <td>
                      <button
                        type="button"
                        className="cursor-pointer underline decoration-dotted"
                        aria-pressed={i === selectedRow}
                        onClick={() => {
                          setSelectedRow(i === selectedRow ? null : i);
                          setSelectedBoard(null);
                        }}
                      >
                        {part.name}
                      </button>
                    </td>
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
          {rooms.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">{t(locale, 'room.title')}</p>
              <ul aria-label={t(locale, 'room.title')}>
                {rooms.map((room, i) => (
                  <li key={room.drawer}>
                    {t(locale, 'room.line', {
                      n: i + 1,
                      clear: room.clear === null ? '–' : formatNumber(locale, room.clear, 1),
                      sides: formatNumber(locale, room.sides, 1),
                      width: formatNumber(locale, room.width, 1),
                      depth: formatNumber(locale, room.depth, 1),
                    })}
                  </li>
                ))}
              </ul>
              <p className="muted">{t(locale, 'room.hint')}</p>
            </div>
          )}
          {milling?.style === 'groove' && (
            <p className="muted">
              {t(locale, 'design.grooveNote', {
                depth: formatNumber(locale, milling.depth),
                offset: formatNumber(locale, milling.offset),
              })}
            </p>
          )}
          {milling?.style === 'rebate' && (
            <p className="muted">
              {t(locale, 'design.rebateNote', {
                width: formatNumber(locale, milling.width),
                depth: formatNumber(locale, box.params.Tb),
              })}
            </p>
          )}
          {zeroHinged > 0 && <p className="muted">{t(locale, 'design.zeroHingesNote')}</p>}
          {tooDeep(boards).length > 0 && (
            <p role="alert" className="text-sm text-red-700">
              {t(locale, 'design.tooDeep', { n: tooDeep(boards).length })}
            </p>
          )}
          {clashes.length > 0 && (
            <p className="text-sm text-amber-700">
              {t(locale, 'custom.overlap')}{' '}
              {clashes.map(([a, b]) => `${labels!.get(a.id)} / ${labels!.get(b.id)}`).join('; ')}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary self-start"
            hidden={!!placed}
            disabled={!valid || parts.length === 0}
            onClick={() =>
              onMakeCutLists(
                parts.map(({ boardIds: _, shape: __, ...part }) => part),
                grainLocks(names),
              )
            }
          >
            {t(locale, 'design.make')}
          </button>
          <button
            type="button"
            className="btn self-start"
            disabled={parts.length === 0 || !valid}
            onClick={() => setDrawing(true)}
          >
            {t(locale, 'drawings.open')}
          </button>
          {drawing && (
            <Suspense fallback={<p className="muted">…</p>}>
              <DrawingsView
                locale={locale}
                name={box.name}
                project={placed?.project ?? ''}
                size={box.params}
                boards={paint([...boards, ...legs], box.finish)}
                names={names}
                onClose={closeDrawings}
              />
            </Suspense>
          )}
        </section>

        <ShapeDrawings locale={locale} parts={parts} />
      </div>

      {box.template === 'custom' && (
        <section
          className="card lg:col-start-1 xl:sticky xl:top-4 xl:col-start-auto xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto xl:overscroll-contain print:hidden"
          aria-label={t(locale, 'panel.selected')}
        >
          <h2 className="font-semibold">{t(locale, 'panel.selected')}</h2>
          <ElementInspector
            key={box.id}
            locale={locale}
            box={box}
            selected={selectedBoard}
            onSelect={pick}
            onChange={edit}
          />
        </section>
      )}
    </div>
  );
}
