// The window the sheets are shown and printed from: how to drill them, whose
// they are, and their numbering through the whole set.
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t, type Locale } from '../../../i18n';
import { JOINTS, type Joint } from '../../core/drilling';
import { useDefaults } from '../defaultsContext';
import type { Cut } from '../../core/frontCuts';
import { CutPlanTable } from '../CutPlanTable';
import { withStock, type HardwareRow } from '../hardware';
import { HardwareTable } from '../HardwareTable';
import { boxPages, BoxSheets, type BoxDrawing, type Drill } from './BoxSheets';

/** The sheets of one project: a box, or a composition. */
export interface Project {
  key: string;
  /** What it is called to begin with, as the composition's name. */
  title: string;
  boxes: BoxDrawing[];
  /** What the whole of it takes besides boards, and what is cut from lengths. */
  hardware?: (drill: Drill) => { rows: HardwareRow[]; cuts: Cut[] };
  /** Sheets before those of the boxes, and how many there are. */
  lead?: {
    pages: number;
    render: (project: string, sheet: (n: number) => string, drill: Drill) => ReactNode;
  };
}

interface Props {
  locale: Locale;
  projects: Project[];
  onClose: () => void;
}

export function PrintSet({ locale, projects, onClose }: Props) {
  const defaults = useDefaults();
  const [joint, setJoint] = useState<Joint>(defaults.joint);
  const [grid, setGrid] = useState(defaults.grid);
  const [adjust, setAdjust] = useState(defaults.pinAdjust);
  /** A project renamed for its sheets; there is a field only for a single one. */
  const [typed, setTyped] = useState<string | null>(null);
  const single = projects.length === 1;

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

  const drill: Drill = { joint, grid, adjust };
  // Sheets are numbered through the whole set, so that a loose one can be put back.
  // What to buy for everything printed opens the set.
  const wanted = projects.flatMap((project) => project.hardware?.(drill) ?? []);
  const shopping = withStock(
    locale,
    wanted.flatMap((w) => w.rows),
    wanted.flatMap((w) => w.cuts),
  );
  let total = shopping.rows.length > 0 && wanted.length > 0 ? 1 : 0;
  const placed = projects.map((project) => {
    const start = total;
    total += project.lead?.pages ?? 0;
    const boxes = project.boxes.map((box) => {
      const before = total;
      total += boxPages(box, drill);
      return { box, before };
    });
    return { project, start, boxes };
  });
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
        {single && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            {t(locale, 'drawings.project')}
            <input
              className="input"
              value={typed ?? projects[0]!.title}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
        )}
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          {t(locale, 'drawings.print')}
        </button>
        <button type="button" className="btn ml-auto" onClick={onClose}>
          {t(locale, 'drawings.close')}
        </button>
        <p className="muted basis-full">{t(locale, 'drawings.warning')}</p>
      </div>

      <div className="mx-auto flex max-w-6xl flex-col gap-4 print:block print:max-w-none">
        {shopping.rows.length > 0 && wanted.length > 0 && (
          <section className="sheet bg-white p-6 text-sm" aria-label={t(locale, 'drawings.shopping')}>
            <h2 className="mb-2 font-semibold">{t(locale, 'drawings.shopping')}</h2>
            <p className="mb-2">
              {projects.map((p) => (single ? (typed ?? p.title) : p.title)).join(', ')} · {sheet(1)}
            </p>
            <HardwareTable locale={locale} rows={shopping.rows} />
            <CutPlanTable locale={locale} plan={shopping.plan} />
          </section>
        )}

        {placed.map(({ project, start, boxes }) => {
          const name = single ? (typed ?? project.title) : project.title;
          return (
            <Fragment key={project.key}>
              {project.lead?.render(name, (n) => sheet(start + n), drill)}
              {boxes.map(({ box, before }) => (
                <BoxSheets
                  key={box.key}
                  locale={locale}
                  drawing={box}
                  drill={drill}
                  project={name}
                  sheet={(n) => sheet(before + n)}
                />
              ))}
            </Fragment>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
