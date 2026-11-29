// Result tables, shared by the screen and every export.
import { materialSize } from '../core/settings';
import type { Ordered } from '../core/boardTypes';
import { bandedSides, compareRows } from '../core/order';
import type { Edge, Part, Settings } from '../core/types';
import { t, type Locale, type MessageId } from '../i18n';
import { edgeName, materialName } from './format';

export type Cell = string | number | null;

export interface Table {
  sheet: string;
  headers: string[];
  rows: Cell[][];
  /** Headings over runs of rows, by the first row of each; not part of exports. */
  groups?: { at: number; title: string }[];
}

export type TableId = 'order' | 'finished';

export function describeEdges(locale: Locale, part: Part): string {
  return (Object.keys(part.edges) as Edge[])
    .map((edge) => {
      const label = part.edges[edge]!.label;
      const name = t(locale, `edge.${edge}`);
      return label ? `${name} (${label})` : name;
    })
    .join(', ');
}

export function buildTable(
  id: TableId,
  result: Ordered,
  settings: Settings,
  locale: Locale,
): Table {
  const headers = (...ids: MessageId[]) => ids.map((key) => t(locale, key));
  const sheet = t(locale, `sheet.${id}`);

  if (id === 'order') {
    const sorted = [...result.rows].sort(compareRows);
    const whole = result.wholeBoards ?? [];
    return {
      sheet,
      headers: headers(
        'column.quantity', 'column.length', 'column.width', 'column.thickness',
        'column.material', 'column.edgeL1', 'column.edgeL2', 'column.remarks',
      ),
      groups: [
        ...sorted.flatMap((row, at) =>
          at > 0 && bandedSides(sorted[at - 1]!) === bandedSides(row)
            ? []
            : [{ at, title: t(locale, `group.banded${bandedSides(row)}`) }],
        ),
        ...(whole.length > 0 ? [{ at: sorted.length, title: t(locale, 'group.whole') }] : []),
      ],
      rows: [...sorted.map((row) => [
        row.quantity,
        row.length,
        row.width,
        row.thickness,
        materialName(locale, row.material),
        edgeName(locale, settings, row.edgeL1),
        edgeName(locale, settings, row.edgeL2),
        row.flags.map((flag) => t(locale, `flag.${flag}`)).join(', '),
      ]),
      // The boards cut in the shop are bought as they come.
      ...whole.map((board): Cell[] => [
        board.count,
        materialSize(settings, board.material).length,
        materialSize(settings, board.material).width,
        board.thickness,
        materialName(locale, board.material),
        '',
        '',
        t(locale, 'order.wholeBoard'),
      ])],
    };
  }

  const columns: MessageId[] = [
    'column.name', 'column.material', 'column.thickness',
    'column.length', 'column.width', 'column.quantity',
  ];
  const cells = (part: Part): Cell[] => [
    part.name,
    materialName(locale, part.material),
    part.thickness,
    part.length,
    part.width,
    part.quantity,
  ];

  return {
    sheet,
    headers: headers(...columns, 'column.edges', 'column.reason'),
    rows: result.exceptions.map(({ part, reason }) => [
      ...cells(part),
      describeEdges(locale, part),
      t(locale, `reason.${reason}`),
    ]),
  };
}
