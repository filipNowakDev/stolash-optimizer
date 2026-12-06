// Everything to buy besides boards, as rows of a table.
import { t, type Locale } from '../../i18n';
import type { Board } from '../core/cabinet';
import { drill, type Joint } from '../core/drilling';
import { fixings } from '../core/elements';
import { doorsOverInner } from '../core/openings';
import { HARDWARE_GROUPS, hardwareItems, type HardwareGroup } from './names';
import { FRONT_STOCK, planCuts, type Cut, type CutItem } from '../core/frontCuts';
import { formatNumber } from '../../ui/format';
import {
  readUltraboxName,
  ULTRABOX,
  ULTRABOX_FRONT_FIXING,
  ULTRABOX_SYNC_SET,
} from '../core/rejs';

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
      const name = `${t(locale, `hw.hinge.${kind}`)} + ${t(locale, 'hw.plate')}`;
      return { name, quantity: cups.get(door.id)!, group: 'hinges' as const };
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

const isCut = (board: Board): board is Board & { item: CutItem } =>
  !!board.item && board.item in FRONT_STOCK;

/**
 * The pieces of one box that are cut from bought lengths, each said by its box
 * and drawer, counted from the top.
 */
export function frontCuts(locale: Locale, boards: Board[], box: string): Cut[] {
  const top = (id: string) =>
    Math.max(...boards.filter((b) => b.drawer === id).map((b) => b.position.y));
  const drawers = [...new Set(boards.flatMap((b) => (b.drawer ? [b.drawer] : [])))].sort(
    (a, b) => top(b) - top(a),
  );
  return boards.filter(isCut).map((board) => ({
    item: board.item,
    length: Math.round(board.size.x * 10) / 10,
    label: `${box}, ${t(locale, 'cuts.drawer', { n: drawers.indexOf(board.drawer!) + 1 })}`,
  }));
}

/** The brackets that hold a cut front, a set to each, by the height of its drawer. */
function brackets(locale: Locale, boards: Board[]): HardwareRow[] {
  const sets = { M: 'ZI4.0MS1', K: 'ZI4.1KS1', E: 'ZI4.2ES1', glass: 'ZI4.4ES1' } as const;
  return boards
    .filter((b) => b.item === 'frontPiece' || b.item === 'frontPieceGroove')
    .map((front) => {
      const metal = boards.find((b) => b.drawer === front.drawer && b.hardware && /MERIVOBOX/.test(b.name ?? ''));
      const height = /MERIVOBOX ([NMKE])\b/.exec(metal?.name ?? '')?.[1];
      const set = front.item === 'frontPieceGroove' ? sets.glass : sets[height as 'M' | 'K' | 'E'];
      return {
        name: `${t(locale, 'hw.brackets')}${set ? ` ${set}` : ''}`,
        quantity: 1,
        group: 'drawers' as const,
      };
    });
}

/** REJS ULTRABOX: the front fixing of each inner drawer, and a synchronizer where push-open needs one. */
function ultrabox(locale: Locale, boards: Board[]): HardwareRow[] {
  const sides = (drawer: string | undefined) =>
    readUltraboxName(boards.find((b) => b.drawer === drawer && b.hardware && b.role === 'drawerSide')?.name);
  const fixings = boards
    .filter((b) => b.item === 'ubFront')
    .flatMap((front) => {
      const own = sides(front.drawer);
      if (!own) return [];
      const name = `${t(locale, 'hw.ubBrackets', { h: String(own.height) })} ${ULTRABOX_FRONT_FIXING[own.height]}`;
      return [{ name, quantity: 1, group: 'drawers' as const }];
    });
  const ids = [...new Set(boards.flatMap((b) => (b.drawer ? [b.drawer] : [])))];
  const beams = ids.flatMap((id) => {
    const own = sides(id);
    const base = boards.find((b) => b.drawer === id && b.role === 'drawerBottom');
    if (!own?.sync || !base) return [];
    // The base is the inside width less 75; the beam is cut to the inside width less 128.
    const cut = base.size.x + ULTRABOX.baseLess - ULTRABOX.beamLess;
    const name = `${t(locale, 'hw.ubSync', { x: formatNumber(locale, cut, 1) })} ${ULTRABOX_SYNC_SET}`;
    return [{ name, quantity: 1, group: 'drawers' as const }];
  });
  return [...fixings, ...beams];
}

/**
 * The rows with the lengths to buy added: planned over all the cuts at once, so
 * that boxes share them. Say how each is cut besides.
 */
export function withStock(locale: Locale, rows: HardwareRow[], cuts: Cut[]) {
  const plan = planCuts(cuts);
  const bars = plan.map(({ item, bars }) => ({
    name: `${t(locale, `cuts.item.${item}`)} ${FRONT_STOCK[item].article}, ${formatNumber(locale, FRONT_STOCK[item].length)} mm`,
    quantity: bars.length,
    group: 'drawers' as const,
  }));
  return { rows: mergeRows([...rows, ...bars]).filter((row) => row.quantity > 0), plan };
}

/**
 * What one box takes: its own width tells the sides its doors hang on. Pieces
 * cut from bought lengths are left to `frontCuts` and `withStock`.
 */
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
  const { confirmats, dowels, pins } = fixings(drilling);
  const fixing = (id: 'confirmats' | 'dowels' | 'pins', quantity: number) => ({
    name: t(locale, `hw.${id}`),
    quantity,
    group: 'fixings' as const,
  });
  return mergeRows([
    ...hardwareItems(locale, boards.filter((board) => !isCut(board))),
    ...brackets(locale, boards),
    ...ultrabox(locale, boards),
    ...runners(locale, boards),
    ...hung,
    fixing('confirmats', confirmats),
    fixing('dowels', dowels),
    fixing('pins', pins),
  ]).filter((row) => row.quantity > 0);
}
