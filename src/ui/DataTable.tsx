import { Fragment } from 'react';
import type { Locale } from '../i18n';
import { formatNumber } from './format';
import type { Table } from './tables';

export function DataTable({ locale, table }: { locale: Locale; table: Table }) {
  return (
    <table className="data">
      <thead>
        <tr>
          {table.headers.map((header) => (
            <th key={header}>{header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, i) => {
          const group = table.groups?.find((g) => g.at === i);
          return (
            <Fragment key={i}>
              {group && (
                <tr className="break-after-avoid">
                  <th colSpan={table.headers.length} className="bg-slate-200 text-left">
                    {group.title}
                  </th>
                </tr>
              )}
              <tr>
                {row.map((cell, j) => (
                  <td key={j}>{typeof cell === 'number' ? formatNumber(locale, cell) : cell}</td>
                ))}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
