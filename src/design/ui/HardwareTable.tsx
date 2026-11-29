// The hardware to buy, one kind to a row.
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
        {rows.map((row) => (
          <tr key={row.name}>
            <td>{row.name}</td>
            <td>{row.quantity}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
