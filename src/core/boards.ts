// How the strips can be ripped from whole boards. Pure and deterministic.
//
// Strips are rectangles on a board whose grain runs along x. They are never
// rotated against the grain: an along-grain strip lies along x, an across-grain
// strip along y. Every cut is a guillotine cut, edge to edge of the piece it
// divides. The goal is the fewest boards, then the fewest meters of cuts.
import { WHOLE_REASONS } from './banding';
import { materialSize } from './settings';
import type { Part, ReasonId, Settings, Strip } from './types';

/** Why a part is delivered cut to size instead of as part of a strip. */
export const WHOLE: ReasonId[] = WHOLE_REASONS;

/** One part delivered cut to size; it takes its place on a board like the strips. */
export interface Whole {
  part: Part;
  /** Whether it may be laid across the board when it does not fit along it. */
  mayTurn: boolean;
}

export interface Rect {
  x: number;
  y: number;
  /** Size along the board length. */
  dx: number;
  /** Size across it. */
  dy: number;
}

/** One piece the wholesaler delivers: a strip, or two still joined as a double blank. */
export interface Blank extends Rect {
  /** Indexes into the strip list; none for a whole element. */
  strips: number[];
  /** The element, when this is not a strip. */
  whole?: Part;
  /** The strip runs across the grain, so along y. */
  turned: boolean;
  /** A whole element with no grain to keep: it may lie either way. */
  either?: boolean;
  /** Along the strip. */
  length: number;
  /** Across the strip. */
  width: number;
  /**
   * The wholesaler's cuts made to free it from the board, mm. Each cut of a board is made
   * when one blank is placed, so over a board these add up to its `cutLength`, whatever the
   * blank is: a strip, a short strip or an element delivered cut to size.
   */
  cutLength: number;
}

export interface Board {
  material: string;
  thickness: number | null;
  blanks: Blank[];
  /** Leftovers of the board outside every strip. */
  free: Rect[];
  /** The wholesaler's cuts. */
  cuts: number;
  /** mm, with the trim. */
  cutLength: number;
  /** The cut that trims one long edge of the board, mm; 0 when the setting is off. */
  trim: number;
}

type Item = Omit<Blank, 'x' | 'y' | 'cutLength'>;

/** Integer micrometers keep sums and comparisons exact. */
const um = (mm: number) => Math.round(mm * 1000);

function items(strips: Strip[], indexes: number[], sawKerf: number): Item[] {
  const result: Item[] = [];
  const unpaired = new Map<string, Item>();
  const size = (item: Item) => {
    item.dx = item.turned ? item.width : item.length;
    item.dy = item.turned ? item.length : item.width;
  };
  for (const index of indexes) {
    const strip = strips[index]!;
    const doubled = strip.flags.includes('doubled');
    const first = doubled ? unpaired.get(strip.groupKey) : undefined;
    if (first) {
      first.strips.push(index);
      unpaired.delete(strip.groupKey);
      continue;
    }
    const item: Item = {
      strips: [index],
      turned: strip.crossCut,
      length: strip.orderLength,
      width: doubled ? 2 * strip.stripWidth + sawKerf : strip.stripWidth,
      dx: 0,
      dy: 0,
    };
    size(item);
    if (doubled) unpaired.set(strip.groupKey, item);
    result.push(item);
  }
  return result;
}

/** Which free rectangle takes the next item: lower is better. */
const FITS: ((free: Rect, item: Item) => number[])[] = [
  (f, i) => [f.dx * f.dy - um(i.dx) * um(i.dy)],
  (f, i) => [Math.min(f.dx - um(i.dx), f.dy - um(i.dy))],
  (f) => [f.y, f.x],
  (f) => [f.x, f.y],
];

/** Whether the first cut runs the whole free rectangle along x (rather than along y). */
const SPLITS: ((free: Rect, dx: number, dy: number) => boolean)[] = [
  () => true,
  () => false,
  (f, dx, dy) => f.dx - dx < f.dy - dy,
  (f, dx, dy) => f.dx - dx >= f.dy - dy,
  // Keep the largest single leftover.
  (f, dx, dy) => f.dx * (f.dy - dy) >= (f.dx - dx) * f.dy,
];

const ORDERS: ((item: Item) => number[])[] = [
  (i) => [i.dy, i.dx],
  (i) => [i.dx, i.dy],
  (i) => [i.dx * i.dy, i.dy],
  (i) => [Math.max(i.dx, i.dy), Math.min(i.dx, i.dy)],
  (i) => [i.dx + i.dy, i.dy],
];

const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
};

interface Sheet {
  blanks: Blank[];
  /** In micrometers. */
  free: Rect[];
  cuts: number;
  cutLength: number;
}

const rotate = (item: Item): Item => ({ ...item, turned: !item.turned, dx: item.dy, dy: item.dx });

/** Places the items one by one. Every item must fit an empty board, as it is given. */
function place(
  order: Item[],
  boardDx: number,
  boardDy: number,
  kerf: number,
  fit: (typeof FITS)[number],
  split: (typeof SPLITS)[number],
  turning = false,
): Sheet[] {
  const sheets: Sheet[] = [];
  for (const item of order) {
    const ways = turning && item.either && item.dx !== item.dy ? [item, rotate(item)] : [item];
    let choice: { sheet: Sheet; at: number; way: Item; score: number[] } | null = null;
    for (const sheet of sheets) {
      for (let at = 0; at < sheet.free.length; at++) {
        const f = sheet.free[at]!;
        for (const way of ways) {
          if (um(way.dx) > f.dx || um(way.dy) > f.dy) continue;
          // Between two ways into one space, the flatter one.
          const score = [...fit(f, way), um(way.dy)];
          if (!choice || compare(score, choice.score) < 0) choice = { sheet, at, way, score };
        }
      }
    }
    if (!choice) {
      const sheet = { blanks: [], free: [{ x: 0, y: 0, dx: boardDx, dy: boardDy }], cuts: 0, cutLength: 0 };
      sheets.push(sheet);
      choice = { sheet, at: 0, way: item, score: [] };
    }

    const { sheet, way } = choice;
    const dx = um(way.dx);
    const dy = um(way.dy);
    const f = sheet.free.splice(choice.at, 1)[0]!;
    const alongX = split(f, dx, dy);
    let made = 0;
    const cut = (length: number) => {
      sheet.cuts++;
      sheet.cutLength += length;
      made += length;
    };
    const keep = (rect: Rect) => {
      if (rect.dx > 0 && rect.dy > 0) sheet.free.push(rect);
    };
    if (dy < f.dy) cut(alongX ? f.dx : dx);
    if (dx < f.dx) cut(alongX ? dy : f.dy);
    keep({ x: f.x, y: f.y + dy + kerf, dx: alongX ? f.dx : dx, dy: f.dy - dy - kerf });
    keep({ x: f.x + dx + kerf, y: f.y, dx: f.dx - dx - kerf, dy: alongX ? dy : f.dy });
    sheet.blanks.push({ ...way, x: f.x / 1000, y: f.y / 1000, cutLength: made / 1000 });
  }
  return sheets;
}

const total = (sheets: Sheet[]) => sheets.reduce((sum, s) => sum + s.cutLength, 0);

/** What a layout choice compares, most important first; lower is better. */
const CHOICES = {
  /** Shortest wholesaler cuts. */
  cuts: (sheets: Sheet[]) => [sheets.length, total(sheets), -chunks(sheets)],
  /** Leftovers in the largest pieces: squares reward one big piece over two small. */
  offcuts: (sheets: Sheet[]) => [sheets.length, -chunks(sheets), total(sheets)],
};
export type Choice = keyof typeof CHOICES;

const chunks = (sheets: Sheet[]) =>
  sheets.reduce((sum, s) => s.free.reduce((a, f) => a + ((f.dx * f.dy) / 1e12) ** 2, sum), 0);

/** Near-best layouts kept per choice, so there is something to compare. */
const KEPT = 4;

/** Element placements tried by the longer search, shared out over the elements. */
const SEARCH_PLACEMENTS = 150_000;

/** How full the boards are, squared: higher when one board is on its way to being empty. */
const crowding = (sheets: Sheet[]) =>
  sheets.reduce((sum, s) => sum + s.blanks.reduce((a, b) => a + (b.dx * b.dy) / 1e6, 0) ** 2, 0);

/**
 * Tries many orders and rules and keeps the best few different ones for each
 * choice, best first. A heuristic, not a proof.
 *
 * With `search`, for boards holding elements only, it goes on to change the
 * best order bit by bit, turning elements whose grain is free either way.
 */
function pack(
  list: Item[],
  boardDx: number,
  boardDy: number,
  kerf: number,
  restarts: number,
  search = false,
): Record<Choice, Sheet[][]> {
  const choices = Object.keys(CHOICES) as Choice[];
  const kept = Object.fromEntries(choices.map((c) => [c, []])) as unknown as Record<
    Choice,
    { score: number[]; sheets: Sheet[] }[]
  >;
  const consider = (order: Item[], fit: number, split: number, turning: boolean) => {
    const sheets = place(order, boardDx, boardDy, kerf, FITS[fit]!, SPLITS[split]!, turning);
    for (const choice of choices) {
      const top = kept[choice];
      const score = CHOICES[choice](sheets);
      if (top.length === KEPT && compare(score, top[KEPT - 1]!.score) >= 0) continue;
      if (top.some((other) => compare(score, other.score) === 0)) continue;
      top.push({ score, sheets });
      top.sort((a, b) => compare(a.score, b.score));
      top.length = Math.min(top.length, KEPT);
    }
    return sheets;
  };
  const sorted = ORDERS.map((key) => [...list].sort((a, b) => compare(key(b), key(a))));
  // Turning is tried as well as not: the greedy choice to turn can cost a board.
  const turnable = list.some((item) => item.either);
  for (const order of sorted) {
    for (let fit = 0; fit < FITS.length; fit++) {
      for (let split = 0; split < SPLITS.length; split++) {
        consider(order, fit, split, false);
        if (turnable) consider(order, fit, split, true);
      }
    }
  }

  // Seeded, so the same job always gives the same layout.
  let seed = 1;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < restarts && list.length > 1; run++) {
    const order = [...sorted[random(sorted.length)]!];
    for (let swaps = 1 + random(4); swaps > 0; swaps--) {
      const a = random(order.length);
      const b = random(order.length);
      [order[a], order[b]] = [order[b]!, order[a]!];
    }
    consider(order, random(FITS.length), random(SPLITS.length), turnable && random(2) === 0);
  }
  if (search && list.length > 1) {
    const score = (sheets: Sheet[]) => [sheets.length, -crowding(sheets), total(sheets)];
    const steps = Math.ceil(SEARCH_PLACEMENTS / list.length);
    // Begins again now and then, so as not to stay in one dead end.
    const round = Math.ceil(steps / 8);
    let current = { order: sorted[0]!, fit: 0, split: 0, score: [Infinity] };
    for (let step = 0; step < steps; step++) {
      if (step % round === 0) {
        current = { order: sorted[(step / round) % sorted.length]!, fit: 0, split: 0, score: [Infinity] };
      }
      const order = [...current.order];
      for (let moves = 1 + random(3); moves > 0; moves--) {
        const a = random(order.length);
        const kind = random(turnable ? 3 : 2);
        if (kind === 0) {
          const b = random(order.length);
          [order[a], order[b]] = [order[b]!, order[a]!];
        } else if (kind === 1) {
          order.splice(random(order.length), 0, ...order.splice(a, 1));
        } else {
          const item = order[a]!;
          const turned = rotate(item);
          // Only an element with free grain, and only if it still fits a board.
          if (item.either && um(turned.dx) <= boardDx && um(turned.dy) <= boardDy) order[a] = turned;
        }
      }
      const fit = random(10) === 0 ? random(FITS.length) : current.fit;
      const split = random(10) === 0 ? random(SPLITS.length) : current.split;
      const next = score(consider(order, fit, split, false));
      // An equal one is taken too, to drift across layouts that score the same.
      if (compare(next, current.score) <= 0) current = { order, fit, split, score: next };
    }
  }
  return Object.fromEntries(choices.map((c) => [c, kept[c].map((k) => k.sheets)])) as Record<
    Choice,
    Sheet[][]
  >;
}

/**
 * Several layouts of the same strips; the first has the fewest boards and the
 * shortest cuts. Takes strips that went through applyDoubling. Material and
 * thickness never share a board.
 */
export function layoutChoices(
  strips: Strip[],
  settings: Settings,
  effort?: number,
  wholes: Whole[] = [],
  /** Spends longer on boards holding elements only. */
  longer = false,
): Board[][] {
  const { sawKerf } = settings;
  interface Stock {
    material: string;
    thickness: number | null;
    indexes: number[];
    whole: Item[];
  }
  const stocks = new Map<string, Stock>();
  const stock = (material: string, thickness: number | null) => {
    const key = JSON.stringify([material, thickness]);
    const found = stocks.get(key) ?? { material, thickness, indexes: [], whole: [] };
    stocks.set(key, found);
    return found;
  };
  strips.forEach((strip, i) => stock(strip.material, strip.thickness).indexes.push(i));
  for (const { part, mayTurn } of wholes) {
    const { length, width } = part;
    const { length: maxLength, width: maxWidth } = materialSize(settings, part.material);
    const along = length <= maxLength && width <= maxWidth;
    const turned = !along && mayTurn && width <= maxLength && length <= maxWidth;
    // One too big for any board stays on its list only.
    if (!(length > 0 && width > 0) || (!along && !turned)) continue;
    const found = stock(part.material, part.thickness);
    for (let n = 0; n < part.quantity; n++)
      found.whole.push({
        strips: [],
        whole: part,
        turned,
        either: mayTurn,
        length,
        width,
        dx: turned ? width : length,
        dy: turned ? length : width,
      });
  }

  const choices = Object.keys(CHOICES) as Choice[];
  const result: Board[][] = Array.from({ length: KEPT * choices.length }, () => []);
  for (const { material, thickness, indexes, whole } of stocks.values()) {
    const list = [...items(strips, indexes, sawKerf), ...whole];
    // Fewer restarts for big jobs, to stay responsive.
    const restarts = effort ?? (list.length > 80 ? 200 : 1500);
    const size = materialSize(settings, material);
    // Elements alone have no strips to follow, and are placed freely.
    const search = longer && indexes.length === 0;
    const packed = pack(list, um(size.length), um(size.width), um(sawKerf), restarts, search);
    // One cut along the whole board, the same for every layout, so it does not steer the search.
    const trim = settings.trimBoardEdge ? size.length : 0;
    const board = (sheet: Sheet): Board => ({
      material,
      thickness,
      blanks: sheet.blanks,
      free: sheet.free.map((f) => ({
        x: f.x / 1000,
        y: f.y / 1000,
        dx: f.dx / 1000,
        dy: f.dy / 1000,
      })),
      cuts: sheet.cuts + (trim > 0 ? 1 : 0),
      cutLength: sheet.cutLength / 1000 + trim,
      trim,
    });
    result.forEach((layout, i) => {
      const top = packed[choices[i % choices.length]!];
      // A material with fewer different layouts repeats its last one.
      const sheets = top[Math.min(Math.floor(i / choices.length), top.length - 1)] ?? [];
      layout.push(...sheets.map(board));
    });
  }
  return result;
}

/** The layout with the fewest boards, then the shortest cuts. */
export const layoutBoards = (
  strips: Strip[],
  settings: Settings,
  effort?: number,
  wholes?: Whole[],
): Board[] => layoutChoices(strips, settings, effort, wholes)[0]!;

/** Where the wholesaler's cut meters come from, mm. Adds up to the boards' `cutLength`. */
export interface CutBreakdown {
  /** Strips ordered at the board's full length. */
  strips: number;
  /** Strips ordered shorter than the board, which also need a cut across. */
  short: number;
  /** Elements delivered cut to size. */
  whole: number;
  /** Trimming one long edge of each board. */
  trim: number;
}

/**
 * Every blank carries the cuts made to free it, so each cut is counted once, under what it frees.
 * The trim frees nothing and is counted by itself.
 */
export function cutBreakdown(boards: Board[], strips: Strip[]): CutBreakdown {
  const sum: CutBreakdown = { strips: 0, short: 0, whole: 0, trim: 0 };
  for (const board of boards) {
    sum.trim += board.trim;
    for (const blank of board.blanks) {
      const short = blank.strips.some((i) => strips[i]?.flags.includes('short'));
      sum[blank.whole ? 'whole' : short ? 'short' : 'strips'] += blank.cutLength;
    }
  }
  return sum;
}

/** Waste share, the shop's cuts and every leftover rectangle of one board. */
export function boardStats(board: Board, strips: Strip[], settings: Settings) {
  const { sawKerf } = settings;
  const { length: maxLength, width: maxWidth } = materialSize(settings, board.material);
  let used = 0;
  let own = 0;
  let ownLength = 0;
  const offcuts: Rect[] = [...board.free];
  const cut = (length: number) => {
    own++;
    ownLength += length;
  };

  for (const blank of board.blanks) {
    // A whole element arrives cut: nothing left for the shop.
    if (blank.whole) used += blank.length * blank.width;
    // The shop rips a double blank apart.
    if (blank.strips.length === 2) cut(blank.length);
    blank.strips.forEach((index, half) => {
      const strip = strips[index]!;
      let end = 0;
      strip.pieces.forEach((piece, i) => {
        used += piece.length * piece.width;
        end += piece.length + (i > 0 ? sawKerf : 0);
        // A narrower part is also ripped to width.
        if (piece.width < strip.stripWidth - 1e-6) cut(piece.length);
        if (i < strip.pieces.length - 1 || end < blank.length - 1e-6) cut(strip.stripWidth);
      });
      const along = end + sawKerf;
      const rest = blank.length - along;
      if (rest <= 0) return;
      const across = half * (strip.stripWidth + sawKerf);
      offcuts.push(
        blank.turned
          ? { x: blank.x + across, y: blank.y + along, dx: strip.stripWidth, dy: rest }
          : { x: blank.x + along, y: blank.y + across, dx: rest, dy: strip.stripWidth },
      );
    });
  }

  return { wastePercent: (1 - used / (maxLength * maxWidth)) * 100, own, ownLength, offcuts };
}
