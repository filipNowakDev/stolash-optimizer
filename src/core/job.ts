// The whole calculation from parsed parts to result lists. Pure.
import { banding } from './banding';
import { materialSize } from './settings';
import {
  boardStats,
  cutBreakdown,
  layoutBoards,
  layoutChoices,
  WHOLE,
  type Board,
  type CutBreakdown,
  type Whole,
} from './boards';
import { classify } from './classify';
import { packColumns, type Solver } from './columns';
import { mergeStrips, type Score } from './fill';
import { applyDoubling, collapseExceptions, collapseParts, orderRows } from './order';
import { pack } from './pack';
import type { Part, PartException, ReasonId, Settings, Strip } from './types';

export const GOALS = ['cuts', 'offcuts', 'work'] as const;
export type Goal = (typeof GOALS)[number];

const VERSIONS = 3;

export interface Metrics {
  boards: number;
  /** Wholesaler cuts, mm: strips, short strips and elements cut to size together. */
  cutLength: number;
  /** The same cuts by what they free from the board; adds up to `cutLength`. */
  cuts: CutBreakdown;
  /** Edge banding on strips and whole elements, mm. */
  banding: number;
  /** The shop's cuts, mm. */
  ownLength: number;
  /** Board area not ending up in a part, mm². */
  waste: number;
  /** Area of leftovers with both sides at least minOffcut, mm². */
  reusable: number;
  /** Sum of squared leftover areas: higher means fewer, larger pieces. */
  chunks: number;
  largest: { dx: number; dy: number } | null;
}

function measureBoards(strips: Strip[], boards: Board[], settings: Settings): Metrics {
  const parts =
    strips.reduce((sum, s) => sum + s.pieces.reduce((a, p) => a + p.length * p.width, 0), 0) +
    boards.reduce(
      (sum, b) => sum + b.blanks.reduce((a, k) => a + (k.whole ? k.length * k.width : 0), 0),
      0,
    );
  const metrics: Metrics = {
    boards: boards.length,
    cutLength: 0,
    cuts: cutBreakdown(boards, strips),
    banding: 0,
    ownLength: 0,
    waste:
      boards.reduce((sum, board) => {
        const { length, width } = materialSize(settings, board.material);
        return sum + length * width;
      }, 0) - parts,
    reusable: 0,
    chunks: 0,
    largest: null,
  };
  for (const board of boards) {
    const stats = boardStats(board, strips, settings);
    metrics.cutLength += board.cutLength;
    metrics.ownLength += stats.ownLength;
    for (const { dx, dy } of stats.offcuts) {
      if (Math.min(dx, dy) < settings.minOffcut) continue;
      metrics.reusable += dx * dy;
      metrics.chunks += ((dx * dy) / 1e6) ** 2;
      if (!metrics.largest || dx * dy > metrics.largest.dx * metrics.largest.dy) {
        metrics.largest = { dx, dy };
      }
    }
  }
  return metrics;
}

/** What each goal compares, most important first; lower is better. Boards always lead. */
const RANK: Record<Goal, (m: Metrics) => number[]> = {
  cuts: (m) => [m.boards, m.cutLength, m.ownLength, -m.reusable],
  offcuts: (m) => [m.boards, -m.chunks, -m.reusable, m.cutLength],
  work: (m) => [m.boards, m.ownLength, m.cutLength, -m.reusable],
};

const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i]! - b[i]!) > 1e-6) return a[i]! - b[i]!;
  }
  return 0;
};

/** Every layout tried under these settings. */
function layouts(
  classified: ReturnType<typeof classify>,
  settings: Settings,
  doubled: Record<string, boolean>,
  solver: Solver | undefined,
  grainLock: Record<string, boolean>,
) {
  const { algorithm } = settings;
  // Ways to fill the strips. Earlier ones win ties: they order less.
  const plain = pack(
    classified.candidates,
    { ...settings, fitNarrower: false },
    algorithm === 'ffd' ? 0 : undefined,
  );
  // Parts delivered cut to size are laid on the boards beside the strips.
  const wholes: Whole[] = [...classified.exceptions, ...plain.exceptions]
    .filter((e) => WHOLE.includes(e.reason))
    .map(({ part }) => ({ part, mayTurn: !(grainLock[part.material] ?? true) }));
  let plans = [{ proven: plain.proven, strips: plain.strips }];
  let areaBound: number | null = null;
  if (algorithm !== 'ffd' && settings.fitNarrower) {
    const fitted = pack(classified.candidates, settings);
    const rate = (stock: Strip[]): Score => {
      // No random restarts: this runs once for every merge tried.
      const boards = layoutBoards(applyDoubling(stock, settings, doubled), settings, 0, wholes);
      return [boards.length, boards.reduce((sum, board) => sum + board.cutLength, 0)];
    };
    plans.unshift(
      { proven: fitted.proven, strips: mergeStrips(fitted.strips, settings, rate) },
      { proven: fitted.proven, strips: fitted.strips },
    );
  }

  // HiGHS orders the least strip area, which is not the goal itself, so its plan
  // competes with the others. First, so it wins ties.
  if (algorithm === 'highs') {
    if (!solver) throw new Error('The HiGHS algorithm needs a loaded solver');
    const columns = packColumns(classified.candidates, settings, solver);
    plans.unshift({ proven: false, strips: columns.strips });
    areaBound = columns.areaBound;
  }

  const candidates = plans.flatMap((plan) => {
    const strips = applyDoubling(plan.strips, settings, doubled);
    return layoutChoices(strips, settings, undefined, wholes).map((boards) => ({
      proven: plan.proven,
      strips,
      boards,
      metrics: measureBoards(strips, boards, settings),
    }));
  });
  // Parts too long for any board; the same however the strips are filled.
  return { candidates, exceptions: plain.exceptions, areaBound };
}

/**
 * The version where the wholesaler makes every cut: no strips, every part is laid straight on a
 * board and delivered cut to size and banded, so nothing is left to cut in the shop. Parts that
 * are elements cut to size anyway are laid the same way. A part too big for a board stays on
 * its list only, as in every other version.
 */
function allByWholesaler(
  classified: ReturnType<typeof classify>,
  settings: Settings,
  grainLock: Record<string, boolean>,
) {
  const mayTurn = (material: string) => !(grainLock[material] ?? true);
  // Too wide, or too thin, to be a strip does not stop a part being cut to size and laid on a board.
  const asStrip = (reason: ReasonId) => reason === 'widthExceedsBoard' || reason === 'nonPositiveWidth';
  const wholes: Whole[] = classified.exceptions
    .filter((e) => WHOLE.includes(e.reason))
    .map(({ part }) => ({ part, mayTurn: mayTurn(part.material) }));
  const exceptions: PartException[] = classified.exceptions.filter((e) => !asStrip(e.reason));
  const parts = [
    ...classified.candidates.map((c) => c.part),
    ...classified.exceptions.filter((e) => asStrip(e.reason)).map((e) => e.part),
  ];
  let laid = 0;
  for (const part of parts) {
    const { length, width } = materialSize(settings, part.material);
    const positive = part.length > 0 && part.width > 0;
    const along = part.length <= length && part.width <= width;
    const turned = mayTurn(part.material) && part.width <= length && part.length <= width;
    if (positive && (along || turned)) {
      wholes.push({ part, mayTurn: mayTurn(part.material) });
      exceptions.push({ part, reason: 'allByWholesaler' });
      laid++;
    } else {
      exceptions.push({
        part,
        reason: !positive ? 'nonPositiveWidth' : part.length > length ? 'longerThanBoard' : 'widthExceedsBoard',
      });
    }
  }
  // With nothing new to lay it would be the same as the other versions.
  if (laid === 0) return null;
  const strips: Strip[] = [];
  const layouts = layoutChoices(strips, settings, undefined, wholes, true).map((boards) => ({
    strips,
    boards,
    metrics: measureBoards(strips, boards, settings),
  }));
  layouts.sort((a, b) => compare(RANK.cuts(a.metrics), RANK.cuts(b.metrics)));
  return { candidate: { proven: false, ...layouts[0]! }, exceptions };
}

/**
 * Different ways to cut the job: up to three with the strip lengths as set, the
 * first being the best for fewest boards and wholesaler cuts, and then one with
 * every part-filled strip ordered short. `goals` says what a version is best at
 * among the layouts with the set lengths; it is empty for an alternative.
 */
export function calculateVersions(
  parts: Part[],
  settings: Settings,
  grainLock: Record<string, boolean>,
  doubled: Record<string, boolean>,
  /** Needed for the 'highs' algorithm only. */
  solver?: Solver,
) {
  const classified = classify(parts, settings, grainLock);
  const { candidates, exceptions, areaBound } = layouts(
    classified,
    settings,
    doubled,
    solver,
    grainLock,
  );

  type Candidate = (typeof candidates)[number];
  // Figures that would read the same in the table count as the same version.
  const shown = ({ metrics: m }: Candidate) =>
    [m.cutLength / 100, m.ownLength / 100, m.reusable / 1e5, m.chunks * 10]
      .map(Math.round)
      .concat(m.boards)
      .join();
  const same = (a: Candidate, b: Candidate) => shown(a) === shown(b);
  /** `everything` is set for the version where the wholesaler makes every cut: its list of parts. */
  const chosen: { candidate: Candidate; goals: Goal[]; short: boolean; everything?: PartException[] }[] = [];
  const ranked = (goal: Goal, from = candidates) =>
    [...from].sort((a, b) => compare(RANK[goal](a.metrics), RANK[goal](b.metrics)));
  for (const goal of GOALS) {
    const best = ranked(goal)[0]!;
    const listed = chosen.find((c) => same(c.candidate, best));
    if (listed) listed.goals.push(goal);
    else chosen.push({ candidate: best, goals: [goal], short: false });
  }
  // Fill up with other layouts: fewest boards first, then ones not beaten on
  // every count by another.
  const beaten = ({ metrics: a }: Candidate) =>
    candidates.some(
      ({ metrics: b }) =>
        b.boards <= a.boards &&
        b.cutLength < a.cutLength &&
        b.ownLength <= a.ownLength &&
        b.chunks > a.chunks,
    );
  const others = ranked('cuts').sort(
    (a, b) => a.metrics.boards - b.metrics.boards || Number(beaten(a)) - Number(beaten(b)),
  );
  for (const candidate of others) {
    if (chosen.length >= VERSIONS) break;
    if (!chosen.some((c) => same(c.candidate, candidate))) {
      chosen.push({ candidate, goals: [], short: false });
    }
  }

  // Offered last, so it never becomes the default.
  if (!settings.shortStrips) {
    const shortened = { ...settings, shortStrips: true, shortStripRatio: 1 };
    const best = ranked('cuts', layouts(classified, shortened, doubled, solver, grainLock).candidates)[0]!;
    if (!chosen.some((c) => same(c.candidate, best))) {
      chosen.push({ candidate: best, goals: [], short: true });
    }
  }

  // Offered after the others, so it never becomes the default: no strips at all, every part cut
  // to size by the wholesaler. With nothing to put on strips it would be the same as the rest.
  const all = allByWholesaler(classified, settings, grainLock);
  if (all) chosen.push({ candidate: all.candidate, goals: [], short: false, everything: all.exceptions });

  const lists = ({ candidate, everything }: (typeof chosen)[number]) => ({
    rows: orderRows(candidate.strips, settings),
    exceptions: collapseExceptions(everything ?? [...classified.exceptions, ...exceptions]),
    unbanded: collapseParts(classified.unbanded),
  });
  const withBanding = chosen.map((entry) => {
    const bands = banding(entry.candidate.strips, lists(entry).exceptions, settings);
    const total = bands.reduce((sum, b) => sum + b.strips + b.whole, 0);
    return { ...entry, bands, total };
  });
  return withBanding.map((entry, i) => {
    const { candidate, goals, short, bands, total, everything } = entry;
    return {
    id: everything ? 'wholesaler' : short ? 'short' : goals.length > 0 ? goals.join('+') : `other${i}`,
    number: i + 1,
    goals,
    short,
    /** The wholesaler makes every cut: no strips, every part delivered cut to size. */
    allByWholesaler: everything !== undefined,
    ...candidate,
    ...lists(entry),
    metrics: { ...candidate.metrics, banding: total },
    /** Per edge product. */
    banding: bands,
    /** Least strip area any packing could order, mm²; only HiGHS gives one. */
    areaBound: short || everything ? null : areaBound,
    /** mm of wholesaler cuts over all boards. */
    cutLength: candidate.metrics.cutLength,
    };
  });
}

/** The default version. */
export const calculate = (...args: Parameters<typeof calculateVersions>) =>
  calculateVersions(...args)[0]!;

export type Result = ReturnType<typeof calculate>;
