// Handles, TIP-ON and the fronts that differ from the rest of their box
// (docs/PRD-designer.md section 8). Pure.
import { hingeOf, type Board } from './cabinet';
import type { Surface } from './finish';

/** `none`: not decided. `grip`: milled into the front or its edge. */
export const HANDLE_TYPES = ['none', 'bar', 'knob', 'grip', 'tipon'] as const;
export type HandleType = (typeof HANDLE_TYPES)[number];

/** Hole spacings bar handles are commonly sold in, mm. */
export const SPACINGS = [96, 128, 160, 192, 256, 320] as const;

/** Where along the front: nearer its top, in its middle, nearer its bottom. */
export const HANDLE_PLACES = ['top', 'middle', 'bottom'] as const;
export type HandlePlace = (typeof HANDLE_PLACES)[number];

export interface Handle {
  type: HandleType;
  /** From hole to hole of a bar. */
  spacing: number;
  /** What to order: a model or colour. */
  name: string;
  colour: string;
  place: HandlePlace;
  /** A door's handle, from the edge that opens. */
  fromSide: number;
  /** From the top or bottom edge to the nearer hole, when not in the middle. */
  fromEnd: number;
}

/** Finishes handles are commonly sold in; the names come from the interface language. */
export const HANDLE_COLOURS = {
  metal: [
    { id: 'brass', colour: '#b59a57' },
    { id: 'gold', colour: '#d4af37' },
    { id: 'bronze', colour: '#80603c' },
    { id: 'copper', colour: '#b87333' },
    { id: 'chrome', colour: '#d5d9de' },
    { id: 'inox', colour: '#a8a9a4' },
  ],
  solid: [
    { id: 'burgundy', colour: '#8a1f3d' },
    { id: 'cashmere', colour: '#cdbfae' },
    { id: 'white', colour: '#f2f1ec' },
    { id: 'black', colour: '#1f1f21' },
    { id: 'graphite', colour: '#4a4d52' },
    { id: 'green', colour: '#2f4a3c' },
    { id: 'navy', colour: '#223152' },
  ],
} as const;

export const PLAIN_HANDLE: Readonly<Handle> = {
  type: 'bar',
  spacing: 160,
  name: '',
  colour: '#8a1f3d',
  place: 'middle',
  fromSide: 40,
  fromEnd: 100,
};

/** The handles a box's doors and drawer fronts have unless one says otherwise. */
export interface Handles {
  door?: Handle;
  drawer?: Handle;
}

/** What one front has of its own. */
export interface FrontOptions {
  handle?: Handle;
  surface?: Surface;
}

export interface Dressed {
  handles?: Handles;
  /** By board id. */
  fronts?: Record<string, FrontOptions>;
}

/** The fronts with one changed; a front with nothing of its own is forgotten. */
export function withFront(
  fronts: Dressed['fronts'],
  id: string,
  part: Partial<FrontOptions>,
): Dressed['fronts'] {
  const next = { ...fronts, [id]: { ...fronts?.[id], ...part } };
  if (!next[id]!.handle && !next[id]!.surface) delete next[id];
  return Object.keys(next).length > 0 ? next : undefined;
}

const isFront = (board: Board) =>
  !board.hardware && (board.role === 'door' || board.role === 'drawerFront' || board.role === 'blind');

/** The boards with each front's handle and own material written on it. */
export function dress(boards: Board[], { handles, fronts }: Dressed): Board[] {
  if (!handles && !fronts) return boards;
  return boards.map((board) => {
    if (!isFront(board)) return board;
    const own = fronts?.[board.id];
    // A fixed front does not open, so the box gives it no handle.
    const usual =
      board.role === 'door' ? handles?.door : board.role === 'drawerFront' ? handles?.drawer : undefined;
    const handle = own?.handle ?? usual;
    return {
      ...board,
      ...(handle && handle.type !== 'none' && { handle }),
      ...(own?.surface && { surface: own.surface }),
    };
  });
}

export interface Point {
  x: number;
  y: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Where a front is drilled for its handle: two holes for a bar, one for a knob. */
export function handleHoles(board: Board, width: number): Point[] {
  const handle = board.handle;
  if (!handle || (handle.type !== 'bar' && handle.type !== 'knob')) return [];
  const { position: p, size: s } = board;
  const long = handle.type === 'bar' ? handle.spacing : 0;
  const door = board.role !== 'drawerFront';
  /** The first hole of a span of `long`, placed within a length from `start`. */
  const along = (start: number, length: number, place: HandlePlace) =>
    place === 'bottom'
      ? start + handle.fromEnd
      : place === 'top'
        ? start + length - handle.fromEnd - long
        : start + (length - long) / 2;
  if (door) {
    // Upright, near the edge that opens.
    const x =
      hingeOf(board, width) === 'left' ? p.x + s.x - handle.fromSide : p.x + handle.fromSide;
    const first = along(p.y, s.y, handle.place);
    return (long > 0 ? [first, first + long] : [first]).map((y) => ({ x: round(x), y: round(y) }));
  }
  // Level, centred across the drawer front.
  const y =
    handle.place === 'bottom'
      ? p.y + handle.fromEnd
      : handle.place === 'top'
        ? p.y + s.y - handle.fromEnd
        : p.y + s.y / 2;
  const first = p.x + (s.x - long) / 2;
  return (long > 0 ? [first, first + long] : [first]).map((x) => ({ x: round(x), y: round(y) }));
}

/** The handles as things to draw: they open and pull out with their fronts. */
export function handleBoards(boards: Board[], width: number): Board[] {
  return boards.flatMap((board) => {
    const holes = handleHoles(board, width);
    if (holes.length === 0) return [];
    const face = board.position.z + board.size.z;
    const piece = (id: string, x0: number, y0: number, x1: number, y1: number, z: number, deep: number): Board => ({
      id: `${board.id}:handle-${id}`,
      role: 'handle',
      material: 'front',
      position: { x: x0, y: y0, z },
      size: { x: x1 - x0, y: y1 - y0, z: deep },
      thicknessAxis: 'z',
      grainAxis: 'y',
      banded: [],
      hardware: true,
      colour: board.handle!.colour,
      drawer: board.drawer,
      // Turned about its door's hinge, not its own edge.
      leaf: { ...board, hinge: hingeOf(board, width) },
    });
    const [a, b = holes[0]!] = holes;
    // A bar overhangs its holes a little; a knob is a stub.
    const over = holes.length > 1 ? 15 : 0;
    const r = holes.length > 1 ? 4 : 14;
    const upright = a!.x === b.x;
    return [
      piece(
        'grip',
        Math.min(a!.x, b.x) - (upright ? r : over || r),
        Math.min(a!.y, b.y) - (upright ? over || r : r),
        Math.max(a!.x, b.x) + (upright ? r : over || r),
        Math.max(a!.y, b.y) + (upright ? over || r : r),
        face + 22,
        2 * 4,
      ),
      ...holes.map((hole, i) => piece(`post-${i}`, hole.x - 4, hole.y - 4, hole.x + 4, hole.y + 4, face, 22)),
    ];
  });
}
