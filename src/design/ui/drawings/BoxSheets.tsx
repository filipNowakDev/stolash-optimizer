// One box's sheets: put together, its list of elements, and each element.
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import type { Board } from '../../core/cabinet';
import { drill, type Joint } from '../../core/drilling';
import { elements } from '../../core/elements';
import { tooDeep } from '../../core/tooDeep';
import type { Names } from '../../core/toParts';
import { boardLabels } from '../labels';
import { CutPlanTable } from '../CutPlanTable';
import { frontCuts, hardwareRows, withStock } from '../hardware';
import { HardwareTable } from '../HardwareTable';
import { AssemblySheet } from './AssemblySheet';
import { DrillingCard, hasCard } from './DrillingCard';
import { PartSheet, ROWS } from './PartSheet';

export interface BoxDrawing {
  key: string;
  /** What the box is called on its sheets. */
  name: string;
  /** Where it stands and how many of it, in a composition. */
  note?: string;
  size: { W: number; H: number; D: number };
  /** Everything built, legs included. */
  boards: Board[];
  names: Names;
}

export interface Drill {
  joint: Joint;
  grid: boolean;
  adjust: boolean;
}

function worked({ boards, size, names }: BoxDrawing, { joint, grid, adjust }: Drill) {
  const drilling = drill(boards, size.W, joint, grid, adjust);
  // The box is named in the title of every sheet, not in each part.
  const found = elements(boards, drilling, { ...names, prefix: '' });
  const fronts = boards.some((b) => b.material === 'front' || b.drawer);
  const card = hasCard(boards, drilling);
  return { drilling, found, fronts, card };
}

const holePages = (holes: number) => Math.ceil(holes / (2 * ROWS));

/** How many sheets the box takes. */
export function boxPages(drawing: BoxDrawing, how: Drill): number {
  const { found, fronts, card } = worked(drawing, how);
  return (fronts ? 2 : 1) + (card ? 1 : 0) + 1 + found.reduce((sum, e) => sum + 1 + holePages(e.holes.length), 0);
}

interface Props {
  locale: Locale;
  drawing: BoxDrawing;
  drill: Drill;
  project: string;
  /** "Sheet n of N" for this box's sheet, from one. */
  sheet: (n: number) => string;
}

export function BoxSheets({ locale, drawing, drill: how, project, sheet }: Props) {
  const { name, note, size, boards } = drawing;
  const mm = (value: number) => formatNumber(locale, value, 1);
  const { drilling, found, fronts, card } = worked(drawing, how);
  // In a composition the lengths are planned over everything, on the first sheets.
  const cuts = frontCuts(locale, boards, name);
  const shopping = withStock(locale, hardwareRows(locale, boards, size.W, how.joint), note ? [] : cuts);
  const hardware = shopping.rows;
  // Which pieces of the box a numbered element stands for.
  const labels = boardLabels(locale, boards.filter((b) => !b.hardware));
  const whose = [
    ...(project.trim() ? [`${t(locale, 'drawings.project')}: ${project.trim()}`] : []),
    `${t(locale, 'drawings.box')}: ${name} (${mm(size.W)} × ${mm(size.H)} × ${mm(size.D)} mm)`,
    ...(note ? [note] : []),
  ].join(' · ');
  const first = (fronts ? 2 : 1) + (card ? 1 : 0) + 2;
  const starts = found.reduce<number[]>(
    (list, _, i) => [...list, i === 0 ? first : list[i - 1]! + 1 + holePages(found[i - 1]!.holes.length)],
    [],
  );

  return (
    <>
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
      {card && (
        <DrillingCard
          locale={locale}
          title={t(locale, 'drawings.card')}
          whose={`${whose} · ${sheet((fronts ? 2 : 1) + 1)}`}
          boards={boards}
          drilling={drilling}
          labels={labels}
        />
      )}

      <section className="sheet mx-auto w-full max-w-3xl bg-white p-6 text-sm print:max-w-none" aria-label={t(locale, 'drawings.list')}>
        <h2 className="mb-2 font-semibold">{t(locale, 'drawings.list')}</h2>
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
        {hardware.length > 0 && (
          <>
            <h3 className="mt-3 font-semibold">{t(locale, 'design.hardware')}</h3>
            <HardwareTable locale={locale} rows={hardware} />
          </>
        )}
        <CutPlanTable locale={locale} plan={shopping.plan} />
        {note && cuts.length > 0 && <p>{t(locale, 'cuts.atStart')}</p>}
        {tooDeep(boards).length > 0 && (
          <p className="font-semibold">{t(locale, 'design.tooDeep', { n: tooDeep(boards).length })}</p>
        )}
        {drilling.unplaced.length > 0 && <p>{t(locale, 'drawings.unplaced')}</p>}
        {drilling.heavy.length > 0 && (
          <p className="font-semibold">
            {t(locale, 'drawings.heavy', {
              doors: drilling.heavy.map((id) => labels.get(id) ?? id).join(', '),
            })}
          </p>
        )}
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
    </>
  );
}
