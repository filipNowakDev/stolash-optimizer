// What the wholesaler needs and nothing else: the strips and elements they cut
// and band, where those lie on their boards, and the boards bought whole. The
// shop's own cuts and the parts inside the strips are left out.
import { useId } from 'react';
import { WHOLE, type Board } from '../core/boards';
import type { BoardType } from '../core/boardTypes';
import type { Result } from '../core/job';
import type { Settings, Strip } from '../core/types';
import { t, type Locale, type MessageId } from '../i18n';
import { DataTable } from './DataTable';
import { Banding, Hatch, Ordered, Piece } from './drawing';
import { formatNumber, materialName } from './format';
import { typeName } from './OrderReport';
import { buildTable, describeEdges, type Table } from './tables';

interface Props {
  locale: Locale;
  settings: Settings;
  /** With what is ordered only. */
  result: Result;
  types: BoardType[];
  selfCut: string[];
}

/** The elements delivered cut to size, as a table. */
function elementTable(locale: Locale, result: Result): Table {
  const columns: MessageId[] = [
    'column.quantity', 'column.length', 'column.width', 'column.thickness',
    'column.material', 'column.edges', 'column.name',
  ];
  return {
    sheet: t(locale, 'sheet.finished'),
    headers: columns.map((id) => t(locale, id)),
    rows: result.exceptions
      .filter((e) => WHOLE.includes(e.reason))
      .map(({ part }) => [
        part.quantity,
        part.length,
        part.width,
        part.thickness,
        materialName(locale, part.material),
        describeEdges(locale, part),
        part.name,
      ]),
  };
}

/** One board with the outlines the wholesaler cuts and the edges they band. */
function WholesalerBoard({
  locale,
  settings,
  board,
  number,
  total,
  strips,
}: {
  locale: Locale;
  settings: Settings;
  board: Board;
  number: number;
  total: number;
  strips: Strip[];
}) {
  const hatch = useId();
  const mm = (value: number) => formatNumber(locale, value, 1);
  const { maxLength, maxWidth } = settings;
  const footer = [
    materialName(locale, board.material),
    board.thickness === null ? '' : `${mm(board.thickness)} mm`,
    t(locale, 'boards.board', { n: number, total }),
    `${mm(maxLength)} × ${mm(maxWidth)} mm`,
    `${t(locale, 'wholesaler.cuts')}: ${board.cuts} (${formatNumber(locale, board.cutLength / 1000, 2)} m)`,
  ];
  return (
    <figure className="max-w-4xl break-inside-avoid py-3 print:max-w-[160mm] print:py-1">
      <svg viewBox={`-4 -4 ${maxLength + 8} ${maxWidth + 8}`} width="100%">
        <defs>
          <Hatch id={hatch} />
        </defs>
        <rect width={maxLength} height={maxWidth} fill={`url(#${hatch})`} stroke="#111827" strokeWidth="8" />
        {board.blanks.map((blank, n) => {
          const strip = blank.strips.length > 0 ? strips[blank.strips[0]!]! : undefined;
          const double = blank.strips.length === 2;
          // A double strip is banded on both its outer sides.
          const banded = !strip ? 0 : double || strip.edgeL2 !== undefined ? 2 : strip.edgeL1 !== undefined ? 1 : 0;
          return (
            <g
              key={blank.strips[0] ?? `whole-${n}`}
              transform={
                blank.turned
                  ? `translate(${blank.x + blank.width} ${blank.y}) rotate(90)`
                  : `translate(${blank.x} ${blank.y})`
              }
            >
              <Piece
                x={0}
                y={0}
                length={blank.length}
                height={blank.width}
                name={
                  blank.whole
                    ? blank.whole.name
                    : t(locale, double ? 'wholesaler.double' : 'wholesaler.strip')
                }
                lengthText={mm(blank.length)}
                widthText={mm(blank.width)}
                banded={banded}
                edges={blank.whole?.edges}
              />
              <Ordered length={blank.length} height={blank.width} />
            </g>
          );
        })}
      </svg>
      <figcaption className="text-center text-sm">{footer.filter(Boolean).join(' · ')}</figcaption>
    </figure>
  );
}

function Legend({ locale }: { locale: Locale }) {
  const hatch = useId();
  return (
    <ul aria-label={t(locale, 'legend.title')} className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      <li className="flex items-center gap-1">
        <svg viewBox="-8 -8 176 76" className="h-4 w-9" aria-hidden="true">
          <Ordered length={160} height={60} />
        </svg>
        <span className="font-semibold">{t(locale, 'legend.ordered')}</span>
      </li>
      <li className="flex items-center gap-1">
        <svg viewBox="-8 -8 176 76" className="h-4 w-9" aria-hidden="true">
          <Banding length={160} y={36} />
        </svg>
        {t(locale, 'legend.banding')}
      </li>
      <li className="flex items-center gap-1">
        <svg viewBox="-8 -8 176 76" className="h-4 w-9" aria-hidden="true">
          <defs>
            <Hatch id={hatch} />
          </defs>
          <rect width={160} height={60} fill={`url(#${hatch})`} stroke="#111827" strokeWidth="5" />
        </svg>
        {t(locale, 'wholesaler.rest')}
      </li>
    </ul>
  );
}

export function WholesalerSheet({ locale, settings, result, types, selfCut }: Props) {
  const cut = types.filter((type) => !selfCut.includes(type.key) && type.boards.length > 0);
  const whole = types.filter((type) => selfCut.includes(type.key) && type.boards.length > 0);
  const order = buildTable('order', result, settings, locale);
  const elements = elementTable(locale, result);
  const size = `${formatNumber(locale, settings.maxLength, 1)} × ${formatNumber(locale, settings.maxWidth, 1)}`;

  return (
    <div className="flex flex-col gap-4" data-testid="wholesaler">
      <h2 className="text-lg font-semibold">{t(locale, 'wholesaler.title')}</h2>
      {order.rows.length > 0 && (
        <section aria-label={t(locale, 'wholesaler.strips')} className="overflow-x-auto">
          <h3 className="font-semibold">{t(locale, 'wholesaler.strips')}</h3>
          <DataTable locale={locale} table={order} />
        </section>
      )}
      {elements.rows.length > 0 && (
        <section aria-label={t(locale, 'wholesaler.elements')} className="break-inside-avoid overflow-x-auto">
          <h3 className="font-semibold">{t(locale, 'wholesaler.elements')}</h3>
          <DataTable locale={locale} table={elements} />
        </section>
      )}
      {whole.length > 0 && (
        <section aria-label={t(locale, 'wholesaler.whole')} className="break-inside-avoid">
          <h3 className="font-semibold">{t(locale, 'wholesaler.whole')}</h3>
          <ul className="list-disc pl-5 text-sm">
            {whole.map((type) => (
              <li key={type.key}>
                {typeName(locale, type)}, {size} mm: {t(locale, 'report.count', { n: type.boards.length })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {cut.map((type) => {
        const title = `${typeName(locale, type)} (${t(locale, 'report.boards', { n: type.boards.length })})`;
        return (
          <section key={type.key} aria-label={title}>
            {type.boards.map((board, i) => (
              // The heading and legend never part from the first board under them.
              <div key={i} className="break-inside-avoid">
                {i === 0 && (
                  <>
                    <h3 className="mt-2 border-b-2 border-slate-800 pb-1 text-lg font-semibold">{title}</h3>
                    <Legend locale={locale} />
                  </>
                )}
                <WholesalerBoard
                  locale={locale}
                  settings={settings}
                  board={board}
                  number={i + 1}
                  total={type.boards.length}
                  strips={result.strips}
                />
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
