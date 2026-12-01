import { estimateResult } from '../core/price';
import type { Result } from '../core/job';
import type { Settings } from '../core/types';
import { t, type Locale } from '../i18n';
import { formatMoney, formatNumber, materialName } from './format';

interface Props {
  locale: Locale;
  /** The current prices. */
  settings: Settings;
  result: Result;
  /** Board types bought whole, as the keys of `typeKey`. */
  selfCut: string[];
}

/** What the chosen version costs, line by line as an invoice would show it. */
export function PriceEstimate({ locale, settings, result, selfCut }: Props) {
  const estimate = estimateResult(result, settings, selfCut);
  if (estimate.lines.length === 0) return null;
  const money = (value: number) => formatMoney(locale, value);
  const name = (line: (typeof estimate.lines)[number]) =>
    line.id === 'boards'
      ? t(locale, 'price.boards', {
          material: `${materialName(locale, line.material!)}${
            line.thickness == null ? '' : ` ${formatNumber(locale, line.thickness)} mm`
          }`,
        })
      : t(locale, `price.${line.id}`);

  return (
    <section aria-label={t(locale, 'price.title')} className="flex flex-col gap-2 overflow-x-auto">
      <h3 className="font-semibold">{t(locale, 'price.title')}</h3>
      <table className="data">
        <thead>
          <tr>
            <th>{t(locale, 'price.item')}</th>
            <th>{t(locale, 'price.quantity')}</th>
            <th>{t(locale, 'price.unit')}</th>
            <th>{t(locale, 'price.net')}</th>
            <th>{t(locale, 'price.gross')}</th>
          </tr>
        </thead>
        <tbody>
          {estimate.lines.map((line, i) => (
            <tr key={i}>
              <td>{name(line)}</td>
              <td
                title={
                  line.unit === 'm' && line.exact !== line.quantity
                    ? t(locale, 'price.exact', { n: formatNumber(locale, line.exact, 2) })
                    : undefined
                }
              >
                {formatNumber(locale, line.quantity, 2)} {t(locale, line.unit === 'pcs' ? 'price.pcs' : 'price.m')}
              </td>
              <td>{money(line.unitGross)}</td>
              <td>{money(line.net)}</td>
              <td>{money(line.gross)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>{t(locale, 'price.total')}</th>
            <td>{money(estimate.net)}</td>
            <td>{money(estimate.gross)}</td>
          </tr>
          <tr>
            <td colSpan={4}>
              {t(locale, 'price.vat')} {formatNumber(locale, settings.vat, 2)} %
            </td>
            <td>{money(estimate.vat)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="muted">{t(locale, 'price.note')}</p>
    </section>
  );
}
