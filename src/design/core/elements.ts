// The numbered elements of the drawings: boards that are cut and drilled alike,
// with their holes measured on the board itself. Pure.
import type { Axis, Board, Face } from './cabinet';
import { milledArea } from './finish';
import type { Drilling, Hole, HoleKind } from './drilling';
import type { Names } from './toParts';
import { toParts } from './toParts';

/** A hole as measured from the lower left corner of the drawn face. */
export interface PartHole {
  /** 'face': the drawn face; 'back': the other one; else into an end or edge. */
  where: 'face' | 'back' | 'left' | 'right' | 'bottom' | 'top';
  x: number;
  y: number;
  d: number;
  depth: number | null;
  kind: HoleKind;
}

export interface Element {
  number: number;
  name: string;
  material: string;
  /** Along the grain, across it, and thick. */
  length: number;
  width: number;
  thickness: number;
  quantity: number;
  /** Which edges are banded, as drawn. */
  banded: ('left' | 'right' | 'bottom' | 'top')[];
  /** The side of the box the drawn face looks to. */
  seen: Face;
  /** Lying, an upright board is measured from its top end. */
  fromTop?: boolean;
  holes: PartHole[];
  /** Runner lines: height on the part and distances from the front edge. */
  marks: { at: number; fromFront: number[]; vertical: boolean }[];
  /** The milled area on the front face, in the part's own measures. */
  milled?: {
    x: number;
    y: number;
    length: number;
    width: number;
    pitch: number;
    pattern: string;
    /** Whether the grooves run across the sheet, along the part's length. */
    along: boolean;
    /** Whether the milled face is the one drawn. */
    seen: boolean;
    /** Groove offsets count from the far side of the area. */
    fromFar?: boolean;
  };
  boardIds: string[];
}

const AXES: Axis[] = ['x', 'y', 'z'];
const UNIT: Record<Axis, [number, number, number]> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const round = (value: number) => Math.round(value * 10) / 10;

const opposite = (face: Face) => `${face[0] === '+' ? '-' : '+'}${face[1]}` as Face;

/**
 * How a board is laid out on paper: seen from `seen`, the grain running across
 * the sheet. A coordinate that runs the other way is counted from the far end.
 */
function layout(board: Board, seen: Face) {
  const t = board.thicknessAxis;
  const u = board.grainAxis;
  const v = AXES.find((a) => a !== t && a !== u)!;
  const [a, b] = [UNIT[u], UNIT[v]];
  const normal = AXES.indexOf(t);
  const cross = [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ][normal]!;
  // Right, up and towards the viewer have to turn the right way round.
  const flip = cross * (seen[0] === '+' ? 1 : -1) < 0;
  const x = (value: number) =>
    round(flip ? board.position[u] + board.size[u] - value : value - board.position[u]);
  const y = (value: number) => round(value - board.position[v]);
  const sides = {
    [`${flip ? '+' : '-'}${u}`]: 'left',
    [`${flip ? '-' : '+'}${u}`]: 'right',
    [`-${v}`]: 'bottom',
    [`+${v}`]: 'top',
  } as Record<Face, 'left' | 'right' | 'bottom' | 'top'>;
  return { t, u, v, x, y, sides, fromTop: u === 'y' && flip };
}

/** The face worth drawing: the one most is drilled into. */
function drawnFace(board: Board, holes: Hole[]): Face {
  const t = board.thicknessAxis;
  const count = (face: Face) =>
    holes.filter((h) => h.face === face && h.depth !== null).length * 2 +
    holes.filter((h) => h.face === face).length;
  const [plus, minus] = [`+${t}` as Face, `-${t}` as Face];
  return count(minus) > count(plus) ? minus : plus;
}

/** Numbers the boards: those alike in size, name and drilling share a number. */
export function elements(boards: Board[], drilling: Drilling, names: Names): Element[] {
  const found = new Map<string, Element>();
  for (const board of boards) {
    if (board.hardware) continue;
    const own = drilling.holes.filter((h) => h.board === board.id);
    const seen = drawnFace(board, own);
    const { t, u, v, x, y, sides, fromTop } = layout(board, seen);
    const holes = own
      .map((hole): PartHole => {
        const where =
          hole.face === seen
            ? ('face' as const)
            : hole.face === opposite(seen)
              ? ('back' as const)
              : sides[hole.face]!;
        // A screw through the board is entered from the other side or this one.
        return {
          where,
          x: x(hole.at[u]),
          y: y(hole.at[v]),
          d: hole.d,
          depth: hole.depth,
          kind: hole.kind,
        };
      })
      .sort((p, q) => p.where.localeCompare(q.where) || p.x - q.x || p.y - q.y || p.d - q.d);
    const marks = drilling.marks
      .filter((m) => m.board === board.id)
      .map((m) => {
        const vertical = u === 'y';
        return {
          at: vertical ? x(m.y) : y(m.y),
          fromFront: m.fromFront,
          vertical,
        };
      })
      .sort((p, q) => p.at - q.at);
    const part = toParts([board], names)[0]!;
    let milled: Element['milled'];
    if (board.milled) {
      const area = milledArea(board, board.milled);
      const corner = (value: { x: number; y: number }) => ({ x: x(value[u as 'x' | 'y']), y: y(value[v as 'x' | 'y']) });
      const [from, to] = [corner({ x: area.x0, y: area.y0 }), corner({ x: area.x1, y: area.y1 })];
      // Ribs run up the front, lines across it.
      const runs = board.milled.pattern === 'lines' ? 'x' : 'y';
      milled = {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        length: round(Math.abs(to.x - from.x)),
        width: round(Math.abs(to.y - from.y)),
        pitch: board.milled.pitch,
        pattern: board.milled.pattern,
        along: u === runs,
        seen: seen === `+${t}`,
      };
    }
    const banded = board.banded.flatMap((f) => (sides[f] ? [sides[f]] : [])).sort();
    const shape = {
      name: part.name,
      material: part.material,
      length: part.length,
      width: part.width,
      thickness: board.size[t],
      banded: Object.keys(part.edges).length > 0 ? banded : [],
      holes,
      marks,
      ...(milled && { milled }),
    };
    const key = JSON.stringify(shape);
    const same = found.get(key);
    if (same) {
      same.quantity++;
      same.boardIds.push(board.id);
    } else
      found.set(key, {
        ...shape,
        ...(fromTop && { fromTop }),
        number: found.size + 1,
        quantity: 1,
        seen,
        boardIds: [board.id],
      });

    // A glued-on panel is cut and numbered too, with nothing drilled in it.
    const panel = names.panel?.(board);
    if (!panel) continue;
    const extra = {
      name: panel.name,
      material: panel.material,
      length: panel.length,
      width: panel.width,
      thickness: panel.thickness!,
      banded: [],
      holes: [],
      marks: [],
    };
    const panelKey = JSON.stringify(extra);
    const alike = found.get(panelKey);
    if (alike) alike.quantity++;
    else found.set(panelKey, { ...extra, number: found.size + 1, quantity: 1, seen: `+${t}` as Face, boardIds: [] });
  }
  return [...found.values()];
}

const ANTICLOCKWISE = { left: 'bottom', right: 'top', bottom: 'right', top: 'left' } as const;
const CLOCKWISE = { left: 'top', right: 'bottom', bottom: 'left', top: 'right' } as const;

/**
 * A long part stood on end: what ran along it runs up, and everything is measured
 * from the new lower left corner. It is turned whichever way keeps its top on
 * top. `length` and `width` keep naming the same sides. A part that is not longer
 * than wide is left as it was.
 */
export function upright(element: Element): Element {
  const { length, width, holes, marks, banded, milled, fromTop } = element;
  if (width >= length) return element;
  const turned = fromTop ? CLOCKWISE : ANTICLOCKWISE;
  /** Where a point of the lying part is on the standing one. */
  const place = (x: number, y: number) =>
    fromTop ? { x: y, y: round(length - x) } : { x: round(width - y), y: x };
  return {
    ...element,
    banded: banded.map((side) => turned[side]),
    holes: holes.map((h) => ({
      ...h,
      ...place(h.x, h.y),
      where: h.where === 'face' || h.where === 'back' ? h.where : turned[h.where],
    })),
    marks: marks.map((m) => ({
      ...m,
      at: m.vertical ? place(m.at, 0).y : place(0, m.at).x,
      vertical: !m.vertical,
    })),
    ...(milled && {
      milled: {
        ...milled,
        // The corner of the area that ends up lower left.
        ...(fromTop
          ? place(milled.x + milled.length, milled.y)
          : place(milled.x, milled.y + milled.width)),
        length: milled.width,
        width: milled.length,
        along: !milled.along,
        fromFar: fromTop ? !milled.along : milled.along,
      },
    }),
  };
}

/** What the drilling takes: screws, dowels, pins and hinges. */
export function fixings(drilling: Drilling) {
  const count = (kind: HoleKind) => drilling.holes.filter((h) => h.kind === kind).length;
  return {
    confirmats: count('confirmat'),
    // One dowel to a hole in a face and one in an end.
    dowels: count('dowel') / 2,
    // Six holes a shelf side to adjust it, but a pin only at each corner.
    pins: (count('pin') / 6) * 2,
    hinges: count('cup'),
  };
}
