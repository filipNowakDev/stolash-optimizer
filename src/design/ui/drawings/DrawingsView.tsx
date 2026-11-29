// The printable set for a box, over the whole window.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import type { Board } from '../../core/cabinet';
import { drill, JOINTS, type Joint } from '../../core/drilling';
import { elements, fixings } from '../../core/elements';
import type { Names } from '../../core/toParts';
import { useDefaults } from '../defaultsContext';
import { hardwareLines } from '../names';
import { AssemblySheet } from './AssemblySheet';
import { PartSheet, ROWS } from './PartSheet';
import { boardLabels } from '../labels';

interface Props {
  locale: Locale;
  name: string;
  /** The composition the box stands in, if it does. */
  project: string;
  size: { W: number; H: number; D: number };
  /** Everything built, legs included. */
  boards: Board[];
  names: Names;
  onClose: () => void;
}

export default function DrawingsView({ locale, name, project: given, size, boards, names, onClose }: Props) {
  const defaults = useDefaults();
  const [joint, setJoint] = useState<Joint>(defaults.joint);
  const [grid, setGrid] = useState(defaults.grid);
  const [adjust, setAdjust] = useState(defaults.pinAdjust);
  const mm = (value: number) => formatNumber(locale, value, 1);
  const box = name.trim() || t(locale, 'sources.box');
  const [project, setProject] = useState(given);

  useEffect(() => {
    // Printing shows the sheets and nothing of the page behind them.
    document.body.classList.add('drawings-open');
    const press = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', press);
    return () => {
      document.body.classList.remove('drawings-open');
      window.removeEventListener('keydown', press);
    };
  }, [onClose]);

  const drilling = drill(boards, size.W, joint, grid, adjust);
  // The box is named in the title of every sheet, not in each part.
  const found = elements(boards, drilling, { ...names, prefix: '' });
  const counts = fixings(drilling);
  const hardware = hardwareLines(locale, boards);
  // Which pieces of the box a numbered element stands for.
  const labels = boardLabels(locale, boards.filter((b) => !b.hardware));
  const whose = [
    ...(project.trim() ? [`${t(locale, 'drawings.project')}: ${project.trim()}`] : []),
    `${t(locale, 'drawings.box')}: ${box} (${mm(size.W)} × ${mm(size.H)} × ${mm(size.D)} mm)`,
  ].join(' · ');
  // Sheets are numbered through the set, so that a loose one can be put back.
  const fronts = boards.some((b) => b.material === 'front' || b.drawer);
  const holePages = (holes: number) => Math.ceil(holes / (2 * ROWS));
  const first = (fronts ? 2 : 1) + 2;
  const starts = found.reduce<number[]>(
    (list, _, i) => [...list, i === 0 ? first : list[i - 1]! + 1 + holePages(found[i - 1]!.holes.length)],
    [],
  );
  const total = (fronts ? 2 : 1) + 1 + found.reduce((sum, e) => sum + 1 + holePages(e.holes.length), 0);
  const sheet = (n: number) => t(locale, 'drawings.sheet', { n, of: total });

  return createPortal(
    <div
      role="dialog"
      aria-label={t(locale, 'drawings.title')}
      className="drawings fixed inset-0 z-50 overflow-auto bg-slate-200 p-4"
    >
      <style>
        {'@page { size: A4 landscape; margin: 10mm; } @page upright { size: A4 portrait; margin: 10mm; }'}
      </style>
      <div className="mx-auto mb-4 flex max-w-6xl flex-wrap items-center gap-3 print:hidden">
        <label className="flex items-center gap-2 text-sm font-semibold">
          {t(locale, 'drawings.joint')}
          <select className="input" value={joint} onChange={(e) => setJoint(e.target.value as Joint)}>
            {JOINTS.map((id) => (
              <option key={id} value={id}>
                {t(locale, `drawings.joint.${id}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} />
          {t(locale, 'drawings.grid')}
        </label>
        <label className="check">
          <input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} />
          {t(locale, 'drawings.adjust')}
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          {t(locale, 'drawings.project')}
          <input className="input" value={project} onChange={(e) => setProject(e.target.value)} />
        </label>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          {t(locale, 'drawings.print')}
        </button>
        <button type="button" className="btn ml-auto" onClick={onClose}>
          {t(locale, 'drawings.close')}
        </button>
        <p className="muted basis-full">{t(locale, 'drawings.warning')}</p>
      </div>

      <div className="mx-auto flex max-w-6xl flex-col gap-4 print:block print:max-w-none">
        <AssemblySheet
          locale={locale}
          title={t(locale, 'drawings.assembly')}
          whose={`${whose} · ${sheet(1)}`}
          size={size}
          boards={boards}
          elements={found}
          fronts={false}
        />
        {fronts && (
          <AssemblySheet
            locale={locale}
            title={t(locale, 'drawings.assemblyFronts')}
            whose={`${whose} · ${sheet(2)}`}
            size={size}
            boards={boards}
            elements={found}
            fronts
          />
        )}

        <section className="sheet bg-white p-6 text-sm" aria-label={t(locale, 'drawings.list')}>
          <h2 className="mb-2 font-semibold">
            {t(locale, 'drawings.list')}
          </h2>
          <p className="mb-2">
            {whose} · {sheet(first - 1)}
          </p>
          <table className="data w-full">
            <thead>
              <tr>
                <th>{t(locale, 'drawings.col.number')}</th>
                {(['name', 'material', 'length', 'width', 'thickness', 'quantity'] as const).map((role) => (
                  <th key={role}>{t(locale, `role.${role}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {found.map((element) => (
                <tr key={element.number}>
                  <td>{element.number}</td>
                  <td>{element.name}</td>
                  <td>{element.material}</td>
                  <td>{mm(element.length)}</td>
                  <td>{mm(element.width)}</td>
                  <td>{mm(element.thickness)}</td>
                  <td>{element.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3">
            <span className="font-semibold">{t(locale, 'drawings.fixings')}</span>{' '}
            {t(locale, 'drawings.counts', counts)}
          </p>
          {hardware.length > 0 && (
            <p>
              <span className="font-semibold">{t(locale, 'design.hardware')}</span> {hardware.join('; ')}
            </p>
          )}
          {drilling.unplaced.length > 0 && <p>{t(locale, 'drawings.unplaced')}</p>}
          {drilling.clashes.length > 0 && (
            <p className="font-semibold">
              {t(locale, 'drawings.clash', {
                doors: drilling.clashes.map((id) => labels.get(id) ?? id).join(', '),
              })}
            </p>
          )}
        </section>

        {found.map((element, i) => (
          <PartSheet
            key={element.number}
            locale={locale}
            element={element}
            whose={whose}
            pieces={element.boardIds.flatMap((id) => labels.get(id) ?? [])}
            sheet={(page) => sheet(starts[i]! + page)}
          />
        ))}
      </div>
    </div>,
    document.body,
  );
}
