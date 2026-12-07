import { useState, type ReactNode } from 'react';
import { boardTypes, orderedOnly } from '../core/boardTypes';
import { cutBreakdown } from '../core/boards';
import type { Result } from '../core/job';
import type { SkippedRow } from '../core/parse';
import { stripParts } from '../core/exportParts';
import { canDouble } from '../core/order';
import type { Settings, Strip } from '../core/types';
import { t, type Locale } from '../i18n';
import { BoardView } from './BoardView';
import { DataTable } from './DataTable';
import { ExportParts } from './ExportParts';
import { downloadCsv, downloadXlsx, toTsv } from './export';
import { defaultEdgeLabel, formatNumber, materialName } from './format';
import { OrderReport, reportSections, typeName } from './OrderReport';
import { PriceEstimate } from './PriceEstimate';
import { PrintPanel, PrintSheet, PRINT_SECTIONS, type PrintSection } from './Print';
import { StripView } from './StripView';
import { Tabs } from './Tabs';
import { WhoDoesWhat } from './WhoDoesWhat';
import { WholesalerSheet } from './Wholesaler';
import { buildTable, type TableId } from './tables';

type Tab = TableId | 'map' | 'strips' | 'report' | 'wholesaler';
const TABS: Tab[] = ['order', 'finished', 'map', 'strips', 'report', 'wholesaler'];

interface Props {
  locale: Locale;
  settings: Settings;
  /** The current settings, for the prices: they apply at once, without a new generation. */
  priceSettings: Settings;
  result: Result;
  /** Board types bought whole and cut in the shop. */
  selfCut: string[];
  onSelfCutChange: (selfCut: string[]) => void;
  skipped: SkippedRow[];
  doubled: Record<string, boolean>;
  onDoubledChange: (doubled: Record<string, boolean>) => void;
  /** Which materials have a grain, for the strip list export. */
  grainLock?: Record<string, boolean>;
}

export function Results({ locale, settings, priceSettings, result, selfCut, onSelfCutChange: setSelfCut, skipped, doubled, onDoubledChange, grainLock }: Props) {
  const [tab, setTab] = useState<Tab>('order');
  const [printed, setPrinted] = useState<PrintSection[]>([...PRINT_SECTIONS]);
  const [mono, setMono] = useState(false);
  const [forWholesaler, setForWholesaler] = useState(false);
  const types = boardTypes(result);
  const ordered = orderedOnly(result, selfCut);
  const isSelfCut = (key: string) => selfCut.includes(key);
  // Strip width can only be non-positive after classification, so it is listed here too.
  const tooThin = result.exceptions.filter((e) => e.reason === 'nonPositiveWidth');
  const skippedCount = skipped.length + tooThin.length;
  // Pairing needs two full-length strips of a group.
  const groups = new Map<string, Strip[]>();
  for (const strip of result.strips) {
    if (canDouble(strip, settings) && !strip.flags.includes('short')) {
      groups.set(strip.groupKey, [...(groups.get(strip.groupKey) ?? []), strip]);
    }
  }
  const pairable = [...groups].filter(([, strips]) => strips.length >= 2);

  const who = () => (
    <WhoDoesWhat locale={locale} settings={settings} result={ordered} types={types} selfCut={selfCut} />
  );
  const wholesaler = () => (
    <WholesalerSheet
      locale={locale}
      settings={settings}
      result={ordered}
      types={types}
      selfCut={selfCut}
    />
  );
  const sections = reportSections(locale, settings, types, selfCut);
  const report = (copyable?: boolean) => (
    <OrderReport locale={locale} sections={sections} copyable={copyable} />
  );

  const legend = (
    <p className="flex flex-wrap gap-4 text-sm">
      <span>
        <span aria-hidden="true">﹏﹏ </span>
        {t(locale, 'boards.edgeBanding')}
      </span>
      <span>
        <span aria-hidden="true" className="font-bold text-blue-700">━━ </span>
        <span className="color-only">{t(locale, 'who.legendOrdered')}</span>
        <span className="mono-only">{t(locale, 'who.legendOrderedMono')}</span>
      </span>
      <span>
        <span aria-hidden="true" className="font-bold text-red-600">╍╍ </span>
        <span className="color-only">{t(locale, 'who.legendCut')}</span>
        <span className="mono-only">{t(locale, 'who.legendCutMono')}</span>
      </span>
    </p>
  );

  // Only what is ordered: none in the all-wholesaler version, or with every type bought whole.
  const orderedStrips = types
    .filter((type) => !isSelfCut(type.key))
    .flatMap((type) => type.strips);
  // A section with nothing in it is left off the paper.
  const empty: Partial<Record<PrintSection, boolean>> = {
    order: ordered.rows.length === 0 && !ordered.wholeBoards?.length,
    strips: orderedStrips.length === 0,
  };

  // The heading, any introduction and the first drawing never part at a page break.
  const lead = (intro: ReactNode, drawings: ReactNode[]) => (
    <>
      <div className="break-inside-avoid">
        {intro}
        {drawings[0]}
      </div>
      {drawings.slice(1)}
    </>
  );

  // The wholesaler cuts only what is ordered from them.
  const cutLength = types
    .filter((type) => !isSelfCut(type.key))
    .flatMap((type) => type.boards)
    .reduce((sum, board) => sum + board.cutLength, 0);

  const sources = cutBreakdown(
    types.filter((type) => !isSelfCut(type.key)).flatMap((type) => type.boards),
    result.strips,
  );

  const boards = (heading?: ReactNode) => {
    const intro = (
      <>
        {heading}
        <h3 className="pt-2 font-semibold">
          {t(locale, 'boards.title', { n: result.boards.length })} ·{' '}
          {t(locale, 'who.wholesalerCuts')}: {formatNumber(locale, cutLength / 1000, 2)} m
        </h3>
        {sources.strips + sources.short + sources.whole > 0 && (
          <p className="text-sm">
            {t(locale, 'who.cutsFrom', {
              strips: formatNumber(locale, sources.strips / 1000, 2),
              short: formatNumber(locale, sources.short / 1000, 2),
              whole: formatNumber(locale, sources.whole / 1000, 2),
              trim: formatNumber(locale, sources.trim / 1000, 2),
            })}
          </p>
        )}
        <p className="text-sm">{t(locale, result.strips.length > 0 ? 'boards.note' : 'boards.noteWhole')}</p>
        <div className="print:hidden">{legend}</div>
      </>
    );
    return types
      .filter((type) => type.boards.length > 0)
      .map((type, group) => {
        const title = `${typeName(locale, type)} (${t(locale, 'report.boards', { n: type.boards.length })})${
          isSelfCut(type.key) ? ` · ${t(locale, 'report.selfCut')}` : ''
        }`;
        return (
          <section key={type.key} aria-label={title} className="not-first:mt-4">
            {lead(
              <>
                {group === 0 && intro}
                <h3 className="mt-2 border-b-2 border-slate-800 pb-1 text-lg font-semibold">{title}</h3>
              </>,
              type.boards.map((board, i) => (
                <BoardView
                  key={i}
                  locale={locale}
                  settings={settings}
                  board={board}
                  number={i + 1}
                  total={type.boards.length}
                  strips={result.strips}
                  selfCut={isSelfCut(type.key)}
                />
              )),
            )}
          </section>
        );
      });
  };

  const strips = (heading?: ReactNode) =>
    orderedStrips.length === 0 ? (
      <p>{t(locale, 'strips.none')}</p>
    ) : lead(
      <>
        {heading}
        {legend}
      </>,
      // Only the strips that are ordered, by board type; numbers stay as on the maps.
      orderedStrips
        .map(({ strip, index }) => (
          <StripView
            key={index}
            locale={locale}
            settings={settings}
            strip={strip}
            number={index + 1}
            withPieceList
          />
        )),
    );

  return (
    <>
      <div className="card print:hidden">
        {skippedCount > 0 && (
          <details className="rounded-lg bg-amber-50 p-3 text-amber-800">
            <summary>{t(locale, 'results.skipped', { n: skippedCount })}</summary>
            <ul className="text-sm">
              {skipped.map((row) => (
                <li key={row.row}>
                  {t(locale, 'results.row', { n: row.row })}: {t(locale, `reason.${row.reason}`)} (
                  {row.text})
                </li>
              ))}
              {tooThin.map(({ part }, i) => (
                <li key={`thin-${i}`}>
                  {part.name} {formatNumber(locale, part.length)} ×{' '}
                  {formatNumber(locale, part.width)}: {t(locale, 'reason.nonPositiveWidth')}
                </li>
              ))}
            </ul>
          </details>
        )}

        {settings.algorithm === 'optimized' && !result.proven && (
          <p className="text-amber-700">{t(locale, 'preview.notProven')}</p>
        )}
        {result.areaBound !== null && (
          <p className="muted">
            {t(locale, 'solver.bound', {
              area: formatNumber(
                locale,
                result.strips.reduce((sum, s) => sum + s.stripWidth * s.orderLength, 0) / 1e6,
                2,
              ),
              bound: formatNumber(locale, result.areaBound / 1e6, 2),
            })}
          </p>
        )}

        {pairable.length > 0 && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-semibold">{t(locale, 'preview.pair')}</legend>
            {pairable.map(([key, [strip, ...others]]) => (
              <label key={key} className="check">
                <input
                  type="checkbox"
                  checked={doubled[key] ?? false}
                  onChange={(event) => onDoubledChange({ ...doubled, [key]: event.target.checked })}
                />
                {[
                  materialName(locale, strip!.material),
                  `${t(locale, 'column.width')} ${formatNumber(locale, strip!.stripWidth)}`,
                  strip!.thickness === null ? '' : `${formatNumber(locale, strip!.thickness)} mm`,
                  strip!.crossCut ? t(locale, 'flag.acrossGrain') : '',
                  `× ${others.length + 1}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </label>
            ))}
          </fieldset>
        )}

        {types.some((type) => type.boards.length > 0) && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-semibold">{t(locale, 'report.choose')}</legend>
            {types
              .filter((type) => type.boards.length > 0)
              .map((type) => (
                <label key={type.key} className="check">
                  <input
                    type="checkbox"
                    checked={!isSelfCut(type.key)}
                    onChange={(event) =>
                      setSelfCut(
                        event.target.checked
                          ? selfCut.filter((key) => key !== type.key)
                          : [...selfCut, type.key],
                      )
                    }
                  />
                  {`${typeName(locale, type)} (${t(locale, 'report.boards', { n: type.boards.length })})`}
                </label>
              ))}
            <p className="muted">{t(locale, 'report.chooseHint')}</p>
          </fieldset>
        )}

        <PriceEstimate locale={locale} settings={priceSettings} result={result} selfCut={selfCut} />

        <PrintPanel
          locale={locale}
          selected={printed}
          onChange={setPrinted}
          mono={mono}
          onMonoChange={setMono}
          wholesaler={forWholesaler}
          onWholesalerChange={setForWholesaler}
        />

        <Tabs
          testId="results-panel"
          active={tab}
          onChange={(next) => {
            setTab(next);
            // Printing from the wholesaler's view prints the wholesaler's pages.
            setForWholesaler(next === 'wholesaler');
          }}
          tabs={TABS.map((id) => ({
            id,
            label: t(locale, `tab.${id}`),
            content: () =>
              id === 'map' ? (
                <>
                  {who()}
                  {boards()}
                </>
              ) : id === 'strips' ? (
                strips()
              ) : id === 'report' ? (
                report(true)
              ) : id === 'wholesaler' ? (
                wholesaler()
              ) : (
                <TableTab key={id} id={id} locale={locale} settings={settings} result={ordered} grainLock={grainLock} />
              ),
          }))}
        />
      </div>

      <PrintSheet
        locale={locale}
        settings={settings}
        result={ordered}
        report={report}
        selected={printed.filter((id) => !empty[id])}
        mono={mono}
        who={who}
        boards={boards}
        strips={strips}
        wholesaler={forWholesaler ? wholesaler() : null}
      />
    </>
  );
}

function TableTab({
  id,
  locale,
  settings,
  result,
  grainLock,
}: {
  id: TableId;
  locale: Locale;
  settings: Settings;
  result: Result;
  grainLock?: Record<string, boolean>;
}) {
  const [copy, setCopy] = useState<'copy' | 'copied' | 'copyFailed'>('copy');
  const [plain, setPlain] = useState(false);
  const table = buildTable(id, result, settings, locale);

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex gap-2">
        <button
          type="button"
          className="btn"
          onClick={() =>
            navigator.clipboard.writeText(toTsv(table, locale)).then(
              () => setCopy('copied'),
              () => setCopy('copyFailed'),
            )
          }
        >
          {t(locale, `action.${copy}`)}
        </button>
        <button type="button" className="btn" onClick={() => downloadCsv(table, locale)}>
          {t(locale, 'action.csv')}
        </button>
        <button type="button" className="btn" onClick={() => void downloadXlsx(table)}>
          {t(locale, 'action.xlsx')}
        </button>
        {id === 'order' && (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={plain} onChange={(event) => setPlain(event.target.checked)} />
            {t(locale, 'export.plainStrips')}
          </label>
        )}
        {id === 'order' && (
          <ExportParts
            locale={locale}
            parts={stripParts(result.rows, t(locale, 'export.stripName'), plain)}
            sources={[]}
            defaultEdgeLabel={defaultEdgeLabel(locale, settings)}
            grainLock={grainLock}
            label={t(locale, 'export.strips')}
          />
        )}
      </div>
      <div className="w-full overflow-x-auto">
        <DataTable locale={locale} table={table} />
      </div>
      {table.rows.length === 0 && <p>{t(locale, 'results.empty')}</p>}
    </div>
  );
}
