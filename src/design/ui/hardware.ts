// Everything to buy besides boards, as rows of a table.
import { t, type Locale } from '../../i18n';
import type { Board } from '../core/cabinet';
import { drill, type Joint } from '../core/drilling';
import { fixings } from '../core/elements';
import { doorsOverInner } from '../core/openings';
import { HARDWARE_GROUPS, hardwareItems, type HardwareGroup } from './names';

export interface HardwareRow {
  name: string;
  quantity: number;
  group: HardwareGroup;
}

/** Rows of one name made one, kind by kind and by name within it. */
export function mergeRows(rows: HardwareRow[]): HardwareRow[] {
  const found = new Map<string, HardwareRow>();
  for (const row of rows) {
    const known = found.get(row.name);
    found.set(row.name, known ? { ...known, quantity: known.quantity + row.quantity } : row);
  }
  const rank = (row: HardwareRow) => HARDWARE_GROUPS.indexOf(row.group);
  return [...found.values()].sort(
    // By the numbers in a name as numbers, so that 128 comes before 1000.
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

/** Hinges, door by door, by the kind each door needs. */
function hinges(locale: Locale, boards: Board[], cups: Map<string, number>): HardwareRow[] {
  const zero = new Set(doorsOverInner(boards).map((door) => door.id));
  return boards
    .filter((board) => board.role === 'door' && cups.has(board.id))
    .map((door) => {
      const kind = door.onFixed
        ? 'corner'
        : zero.has(door.id)
          ? 'zero'
          : door.handle?.type === 'tipon'
            ? 'free'
            : 'clip';
      return { name: t(locale, `hw.hinge.${kind}`), quantity: cups.get(door.id)!, group: 'hinges' as const };
    });
}

/** A pair of runners to each drawer made of board; bought drawers bring their own. */
function runners(locale: Locale, boards: Board[]): HardwareRow[] {
  const ids = [...new Set(boards.flatMap((b) => (b.drawer ? [b.drawer] : [])))];
  return ids.flatMap((id) => {
    const own = boards.filter((b) => b.drawer === id);
    if (own.some((b) => b.hardware && b.role === 'drawerSide')) return [];
    const side = own.find((b) => b.role === 'drawerSide');
    if (!side) return [];
    const name = t(locale, 'hw.runners', { mm: String(Math.round(side.size.z)) });
    return [{ name, quantity: 1, group: 'drawers' as const }];
  });
}

/** What one box takes: its own width tells the sides its doors hang on. */
export function hardwareRows(
  locale: Locale,
  boards: Board[],
  width: number,
  joint: Joint,
): HardwareRow[] {
  const drilling = drill(boards, width, joint);
  const cups = new Map<string, number>();
  for (const hole of drilling.holes)
    if (hole.kind === 'cup') cups.set(hole.board, (cups.get(hole.board) ?? 0) + 1);
  const hung = hinges(locale, boards, cups);
  const count = hung.reduce((sum, row) => sum + row.quantity, 0);
  const { confirmats, dowels, pins } = fixings(drilling);
  const fixing = (id: 'confirmats' | 'dowels' | 'pins' | 'plates', quantity: number) => ({
    name: t(locale, `hw.${id}`),
    quantity,
    group: (id === 'plates' ? 'hinges' : 'fixings') as HardwareGroup,
  });
  return mergeRows([
    ...hardwareItems(locale, boards),
    ...runners(locale, boards),
    ...hung,
    fixing('plates', count),
    fixing('confirmats', confirmats),
    fixing('dowels', dowels),
    fixing('pins', pins),
  ]).filter((row) => row.quantity > 0);
}
