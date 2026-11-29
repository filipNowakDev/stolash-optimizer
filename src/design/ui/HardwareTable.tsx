// The hardware to buy, one kind to a row.
import { Fragment } from 'react';
import { t, type Locale } from '../../i18n';
import type { HardwareRow } from './hardware';

export function HardwareTable({ locale, rows }: { locale: Locale; rows: HardwareRow[] }) {
  if (rows.length === 0) return null;
  return (
    <table className="data w-full text-sm" aria-label={t(locale, 'design.hardware')}>
      <thead>
        <tr>
          <th>{t(locale, 'hw.column')}</th>
          <th>{t(locale, 'role.quantity')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <Fragment key={row.name}>
            {/* The rows come kind by kind: each kind under its own heading. */}
            {row.group !== rows[i - 1]?.group && (
              <tr className="break-after-avoid">
                <th colSpan={2} className="bg-slate-200 text-left">
                  {t(locale, `hw.group.${row.group}`)}
                </th>
              </tr>
            )}
            <tr>
              <td>{row.name}</td>
              <td>{row.quantity}</td>
            </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
