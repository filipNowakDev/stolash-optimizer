import { Component, lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Part } from '../../core/types';
import { t, type Locale, type MessageId } from '../../i18n';
import type { LibraryStore } from '../../store/LibraryStore';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import { CarcassForm, type Drafts } from './CarcassForm';
import { BackSettings } from './BackSettings';
import { BoxSettings } from './BoxSettings';
import { ElementInspector } from './ElementInspector';
import { ElementList } from './ElementList';
import { boardLabels } from './labels';
import { toCustom, type Box } from '../core/box';
import { buildCabinet, hingeOf, type Board } from '../core/cabinet';
import { buildCustom, overlaps } from '../core/custom';
import { grainLocks, toParts, type Names } from '../core/toParts';
import { backOf } from '../core/back';
import { doorsOverInner } from '../core/openings';
import { Library } from './Library';
import { useHistory } from './useHistory';
import { ShapeDrawings } from './ShapeDrawings';
import { Sketch } from './Sketch';
import { VIEW_HEIGHT } from './viewHeight';
import type { View } from './Preview3D';

const Preview3D = lazy(() => import('./Preview3D'));

/** The 3D view may fail to load; the form and board list still work. */
class PreviewBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const namesFor = (locale: Locale, boxName: string): Names => {
  const name = (id: MessageId) => t(locale, id);
  return {
    prefix: boxName.trim() && `${boxName.trim()} – `,
    shaped: name('shape.mark'),
    roles: {
      side: name('design.role.side'),
      top: name('design.role.top'),
      bottom: name('design.role.bottom'),
      rail: name('design.role.rail'),
      shelf: name('design.role.shelf'),
      back: name('design.role.back'),
      door: name('design.role.door'),
      panel: name('design.role.panel'),
      blind: name('design.role.blind'),
      drawerFront: name('design.role.drawerFront'),
      drawerSide: name('design.role.drawerSide'),
      drawerEnd: name('design.role.drawerEnd'),
      drawerBottom: name('design.role.drawerBottom'),
      drawerBack: name('design.role.drawerBack'),
    },
    materials: {
      carcass: name('design.material.carcass'),
      front: name('design.material.front'),
      back: name('design.material.back'),
    },
  };
};

interface Props {
  locale: Locale;
  library: LibraryStore;
  box: Box;
  onChange: (box: Box) => void;
  onMakeCutLists: (parts: Part[], grainLock: Record<string, boolean>) => void;
}

export function DesignView({ locale, library, box, onChange, onMakeCutLists }: Props) {
  const [drafts, setDrafts] = useState<Drafts>({});
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [selectedBoard, setSelectedBoard] = useState<string | null>(null);
  const [view, setView] = useState<{ name: View; turn: number }>({ name: 'angle', turn: 0 });
  const [hideFronts, setHideFronts] = useState(false);
  const [openDoors, setOpenDoors] = useState(false);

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
  const boards = lastBoards.current;

  // A carcass field holding text that is not a number blocks the cut lists too.
  const unread = !!carcass && Object.values(drafts).some((text) => parseInput(text) === null);
  const valid = (custom ? custom.errors.length === 0 : !!carcass?.boards) && !unread;
  const names = namesFor(locale, box.name);
  const parts = toParts(boards, names);
  const selectedKey = (
    (selectedRow !== null && parts[selectedRow]?.boardIds) ||
    (selectedBoard ? [selectedBoard] : [])
  ).join();
  const selected = useMemo(() => (selectedKey ? selectedKey.split(',') : []), [selectedKey]);
  const boxWidth = box.params.W;
  const shown = useMemo(
    () =>
      boards
        // A blind front is fixed: it stays when the doors are out of the way.
        .filter((board) => !(hideFronts && board.material === 'front' && board.role !== 'blind'))
        .map((board) =>
          board.role === 'door' ? { ...board, hinge: hingeOf(board, boxWidth) } : board,
        ),
    [boards, hideFronts, boxWidth],
  );

  const labels = box.template === 'custom' ? boardLabels(locale, box.boards) : null;
  const clashes = custom ? overlaps(custom.boards) : [];
  const zeroHinged = doorsOverInner(boards).length;
  const milling =
    box.template === 'custom'
      ? backOf(box.params, box.boards)
      : box.params.back === 'groove'
        ? { style: 'groove' as const, offset: box.params.grooveOffset, depth: box.params.grooveDepth }
        : box.params.back === 'rebate'
          ? { style: 'rebate' as const, width: box.params.rebateWidth }
          : null;
  // One entry per drawer and piece: its two metal sides are one set.
  const lines = new Set(
    boards
      .filter((board) => board.hardware)
      .map((board) => {
        const text = board.item
          ? t(locale, `hw.${board.item}`, {
              x: formatNumber(locale, board.size.x, 1),
              y: formatNumber(locale, board.size.y, 1),
            })
          : board.inner
            ? `${board.name}, ${t(locale, 'design.innerDrawer')}`
            : board.name!;
        return `${board.drawer ?? board.id}\n${text}`;
      }),
  );
  const bought = new Map<string, number>();
  for (const line of lines) {
    const item = line.slice(line.indexOf('\n') + 1);
    bought.set(item, (bought.get(item) ?? 0) + 1);
  }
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
    setView({ name: 'angle', turn: view.turn + 1 });
  };

  return (
    // Left: the box as a whole. Middle: what it looks like. Right: the element picked.
    <div
      className={`grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] print:block ${custom ? 'xl:grid-cols-[19rem_minmax(0,1fr)_21rem]' : ''}`}
    >
      <div className="flex flex-col gap-6 print:hidden">
        <Library
          locale={locale}
          library={library}
          box={box}
          valid={valid}
          onChange={onChange}
          onOpen={takeOver}
        />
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

      <div className="flex min-w-0 flex-col gap-6">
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

        <section className="card print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            {(['angle', 'front', 'side', 'top'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className="btn"
                onClick={() => setView({ name, turn: view.turn + 1 })}
              >
                {t(locale, `design.view.${name}`)}
              </button>
            ))}
            <label className="check">
              <input
                type="checkbox"
                checked={openDoors}
                onChange={(event) => setOpenDoors(event.target.checked)}
              />
              {t(locale, 'design.openDoors')}
            </label>
            {/* A custom box has these on its drawing board, and they cover both views. */}
            {!custom && <div className="ml-auto flex gap-2">{tools}</div>}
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
          </div>
          <PreviewBoundary fallback={<p className="muted">{t(locale, 'design.noPreview')}</p>}>
            <Suspense fallback={<div className={`${previewHeight} rounded-lg bg-slate-100`} />}>
              <Preview3D
                boards={shown}
                open={openDoors}
                selected={selected}
                view={view}
                fallback={t(locale, 'design.noPreview')}
                height={previewHeight}
              />
            </Suspense>
          </PreviewBoundary>
        </section>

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
                  <tr key={part.boardIds[0]} className={i === selectedRow ? 'font-semibold' : ''}>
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
          {(bought.size > 0 || zeroHinged > 0) && (
            <p className="text-sm">
              <span className="font-semibold">{t(locale, 'design.hardware')}</span>{' '}
              {[
                ...[...bought].map(([item, n]) => `${n} × ${item}`),
                ...(zeroHinged > 0 ? [t(locale, 'design.zeroHinges', { n: zeroHinged })] : []),
              ].join('; ')}
            </p>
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
          {clashes.length > 0 && (
            <p className="text-sm text-amber-700">
              {t(locale, 'custom.overlap')}{' '}
              {clashes.map(([a, b]) => `${labels!.get(a.id)} / ${labels!.get(b.id)}`).join('; ')}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary self-start"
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
        </section>

        <ShapeDrawings locale={locale} parts={parts} />
      </div>

      {box.template === 'custom' && (
        <section
          className="card lg:col-start-1 xl:sticky xl:top-4 xl:col-start-auto xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto print:hidden"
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
