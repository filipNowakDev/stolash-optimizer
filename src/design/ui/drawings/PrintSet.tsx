// The window the sheets are shown and printed from: how to drill them, whose
// they are, and their numbering through the whole set.
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t, type Locale } from '../../../i18n';
import { JOINTS, type Joint } from '../../core/drilling';
import { useDefaults } from '../defaultsContext';
import { boxPages, BoxSheets, type BoxDrawing, type Drill } from './BoxSheets';

interface Props {
  locale: Locale;
  /** The project to start with, as the composition's name. */
  project: string;
  boxes: BoxDrawing[];
  /** Sheets before those of the boxes, and how many there are. */
  lead?: { pages: number; render: (project: string, sheet: (n: number) => string) => ReactNode };
  onClose: () => void;
}

export function PrintSet({ locale, project: given, boxes, lead, onClose }: Props) {
  const defaults = useDefaults();
  const [joint, setJoint] = useState<Joint>(defaults.joint);
  const [grid, setGrid] = useState(defaults.grid);
  const [adjust, setAdjust] = useState(defaults.pinAdjust);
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

  const drill: Drill = { joint, grid, adjust };
  // Sheets are numbered through the set, so that a loose one can be put back.
  const counts = boxes.map((box) => boxPages(box, drill));
  const before = counts.map((_, i) => (lead?.pages ?? 0) + counts.slice(0, i).reduce((a, b) => a + b, 0));
  const total = (lead?.pages ?? 0) + counts.reduce((a, b) => a + b, 0);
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
        {lead?.render(project, sheet)}
        {boxes.map((box, i) => (
          <BoxSheets
            key={box.key}
            locale={locale}
            drawing={box}
            drill={drill}
            project={project}
            sheet={(n) => sheet(before[i]! + n)}
          />
        ))}
      </div>
    </div>,
    document.body,
  );
}
