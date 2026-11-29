// Which inner front is cut from which bought length.
import { Fragment } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import { FRONT_STOCK, type CutPlan } from '../core/frontCuts';

export function CutPlanTable({ locale, plan }: { locale: Locale; plan: CutPlan[] }) {
  if (plan.length === 0) return null;
  const mm = (value: number) => formatNumber(locale, value, 1);
  return (
    <table className="data w-full text-sm" aria-label={t(locale, 'cuts.title')}>
      <thead>
        <tr>
          <th>{t(locale, 'cuts.bar')}</th>
          <th>{t(locale, 'cuts.pieces')}</th>
          <th>{t(locale, 'cuts.left')}</th>
        </tr>
      </thead>
      <tbody>
        {plan.map(({ item, bars, tooLong }) => (
          <Fragment key={item}>
            <tr className="break-after-avoid">
              <th colSpan={3} className="bg-slate-200 text-left">
                {t(locale, `cuts.item.${item}`)} {FRONT_STOCK[item].article}, {FRONT_STOCK[item].length} mm:{' '}
                {t(locale, 'report.count', { n: bars.length })}
              </th>
            </tr>
            {bars.map((bar, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>
                  {bar.cuts.map((cut, n) => (
                    <div key={n}>
                      {mm(cut.length)} mm: {cut.label}
                    </div>
                  ))}
                </td>
                <td>{mm(bar.left)} mm</td>
              </tr>
            ))}
            {tooLong.map((cut, i) => (
              <tr key={`long-${i}`} className="font-semibold text-red-700">
                <td>!</td>
                <td colSpan={2}>
                  {t(locale, 'cuts.tooLong')} {mm(cut.length)} mm: {cut.label}
                </td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
