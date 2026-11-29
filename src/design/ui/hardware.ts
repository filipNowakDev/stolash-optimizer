// Everything to buy besides boards, as rows of a table.
import { t, type Locale } from '../../i18n';
import type { Board } from '../core/cabinet';
import { drill, type Joint } from '../core/drilling';
import { fixings } from '../core/elements';
import { doorsOverInner } from '../core/openings';
import { hardwareLines } from './names';

export interface HardwareRow {
  name: string;
  quantity: number;
}

/** Rows of one name made one. */
export function mergeRows(rows: HardwareRow[]): HardwareRow[] {
  const found = new Map<string, number>();
  for (const { name, quantity } of rows) found.set(name, (found.get(name) ?? 0) + quantity);
  return [...found].map(([name, quantity]) => ({ name, quantity }));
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
      return { name: t(locale, `hw.hinge.${kind}`), quantity: cups.get(door.id)! };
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
    return [{ name: t(locale, 'hw.runners', { mm: String(Math.round(side.size.z)) }), quantity: 1 }];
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
  });
  // The lines counted already, but for the hinge notes, which the hinges replace.
  const notes = new Set(
    [t(locale, 'design.cornerHinges', { n: 0 }), t(locale, 'design.zeroHinges', { n: 0 })].map((note) =>
      note.slice(0, note.indexOf(':')),
    ),
  );
  const listed = hardwareLines(locale, boards).flatMap((line) => {
    if ([...notes].some((note) => line.startsWith(note))) return [];
    const [, quantity, name] = /^(\d+) × (.*)$/.exec(line)!;
    return [{ name: name!, quantity: Number(quantity) }];
  });
  return mergeRows([
    ...listed,
    ...runners(locale, boards),
    ...hung,
    fixing('plates', count),
    fixing('confirmats', confirmats),
    fixing('dowels', dowels),
    fixing('pins', pins),
  ]).filter((row) => row.quantity > 0);
}
