// What a box is made of and how it looks (docs/PRD-designer.md section 8). Pure.
import { isWood } from '../../core/parse';
import type { Board } from './cabinet';

/** The board itself with how it is faced, as it is ordered. */
export const KINDS = [
  'chipboard',
  'chipboardVeneer',
  'mdf',
  'mdfVeneer',
  'blockboard',
  'blockboardVeneer',
  'plywood',
  'solid',
] as const;
export type Kind = (typeof KINDS)[number];

/** Chipboard crumbles under a cutter, faced or not. */
export const millable = (kind: Kind) => kind !== 'chipboard' && kind !== 'chipboardVeneer';
/** A cutter goes through a thin facing into the core. */
export const facedThin = (kind: Kind) =>
  kind === 'mdfVeneer' || kind === 'blockboardVeneer' || kind === 'plywood';
/** The thickness a board of this kind is usually bought in, mm. */
export const usualThickness = (kind: Kind) =>
  kind === 'blockboard' || kind === 'blockboardVeneer' ? 19 : 18;
/** Whether a board of this kind and decor shows a grain, which parts must follow. */
export const keepsGrain = ({ kind, decor }: { kind: Kind; decor: string }) =>
  !['chipboard', 'mdf'].includes(kind) || isWood(decor);
/** Lacquered or solid: no edge to cover. */
export const unbanded = (kind: Kind) => kind === 'mdf' || kind === 'solid';

/** What is milled into the face of a front. */
export const PATTERNS = ['smooth', 'frame', 'ribbed', 'lines'] as const;
export type Pattern = (typeof PATTERNS)[number];

export const MILL_SIDES = ['all', 'left', 'right', 'top', 'bottom'] as const;
export type MillSide = (typeof MILL_SIDES)[number];

/** A pattern and the part of the front it covers. */
export interface Milling {
  pattern: Pattern;
  /** The whole front, or the part along one edge. */
  side: MillSide;
  /** Of the width (left, right) or height (top, bottom) it covers, 0 to 1. */
  share: number;
  /** That width or height in mm instead, whatever the front's size. */
  extent?: number;
  /** From one groove to the next, mm. */
  pitch: number;
  /** A milled panel glued onto the front, instead of cutting into it. */
  applied?: boolean;
  /** The thickness of that panel, mm. */
  panel?: number;
}

export const PANEL_THICKNESS = 8;

export const PLAIN_MILLING: Readonly<Milling> = { pattern: 'ribbed', side: 'all', share: 0.5, pitch: 30 };

export interface Surface {
  kind: Kind;
  /** The decor or paint as it will be ordered. */
  decor: string;
  /** For the drawings, "#rrggbb". */
  colour: string;
  /** Whether the decor runs one way, so that parts may not be turned. */
  grain: boolean;
}

export interface FrontSurface extends Surface {
  pattern: Pattern;
  side?: MillSide;
  share?: number;
  extent?: number;
  pitch?: number;
  applied?: boolean;
  panel?: number;
}

/** A surface left out is not decided: the part list names it only by its use. */
export interface Finish {
  body?: Surface;
  front?: FrontSurface;
  /** Drawer boards, boxes and the wooden parts of bought drawers; absent, as the body. */
  drawer?: Surface;
}

/** Common decors to start from; the names come from the interface language. */
export const DECORS = [
  { id: 'white', colour: '#f2f1ec', grain: false },
  { id: 'cashmere', colour: '#cdbfae', grain: false },
  { id: 'grey', colour: '#a4a8ad', grain: false },
  { id: 'graphite', colour: '#4a4d52', grain: false },
  { id: 'black', colour: '#2b2b2d', grain: false },
  { id: 'oak', colour: '#c28f55', grain: true },
  { id: 'sonoma', colour: '#d5bf99', grain: true },
  { id: 'artisan', colour: '#b8915f', grain: true },
  { id: 'walnut', colour: '#6e4a32', grain: true },
] as const;

/** The boards that open or face the room, and so may be milled. */
export const isFace = (board: Board) =>
  board.role === 'door' || board.role === 'drawerFront' || board.role === 'blind';

/**
 * What this board has milled: its own choice, or the box's for its fronts. A
 * board that cannot be cut into takes a glued-on panel.
 */
export function millingOf(board: Board, finish: Finish | undefined): Milling | null {
  if (!isFace(board) || board.hardware) return null;
  const front = finish?.front;
  const made = board.surface ?? front;
  const chosen =
    board.milling ??
    (front && {
      pattern: front.pattern,
      side: front.side ?? PLAIN_MILLING.side,
      share: front.share ?? PLAIN_MILLING.share,
      pitch: front.pitch ?? PLAIN_MILLING.pitch,
      extent: front.extent,
      applied: front.applied,
      panel: front.panel,
    });
  if (!chosen || chosen.pattern === 'smooth') return null;
  const applied = chosen.applied || (!!made && !millable(made.kind));
  return { ...chosen, applied, panel: chosen.panel ?? PANEL_THICKNESS };
}

/** The part of a front that is milled, as seen from the front. */
export function milledArea({ position: p, size: s }: Board, { side, share, extent }: Milling) {
  /** How much of a length is milled; never more than there is. */
  const of = (length: number) => {
    if (side === 'all') return length;
    return Math.min(length, Math.max(0, extent ?? share * length));
  };
  const [width, height] = [of(s.x), of(s.y)];
  return {
    x0: side === 'right' ? p.x + s.x - width : p.x,
    x1: side === 'left' ? p.x + width : p.x + s.x,
    y0: side === 'top' ? p.y + s.y - height : p.y,
    y1: side === 'bottom' ? p.y + height : p.y + s.y,
  };
}

export type Line = [x0: number, y0: number, x1: number, y1: number];

/** The grooves of a milled front, for drawing it. */
export function millingLines(board: Board): Line[] {
  const milled = board.milled;
  if (!milled) return [];
  const { x0, x1, y0, y1 } = milledArea(board, milled);
  const lines: Line[] = [];
  const pitch = Math.max(5, milled.pitch);
  const rectangle = (inset: number) =>
    lines.push(
      [x0 + inset, y0 + inset, x1 - inset, y0 + inset],
      [x1 - inset, y0 + inset, x1 - inset, y1 - inset],
      [x1 - inset, y1 - inset, x0 + inset, y1 - inset],
      [x0 + inset, y1 - inset, x0 + inset, y0 + inset],
    );
  if (milled.pattern === 'frame') {
    // Narrower where the area is too small for a full frame.
    const inset = Math.min(70, Math.min(x1 - x0, y1 - y0) / 4);
    rectangle(inset);
    rectangle(inset + 8);
  }
  if (milled.pattern === 'ribbed')
    for (let x = x0 + pitch / 2; x < x1; x += pitch) lines.push([x, y0, x, y1]);
  if (milled.pattern === 'lines')
    for (let y = y0 + pitch / 2; y < y1; y += pitch) lines.push([x0, y, x1, y]);
  // Where a part is milled, the line between it and the flat rest.
  if (milled.side === 'left') lines.push([x1, y0, x1, y1]);
  if (milled.side === 'right') lines.push([x0, y0, x0, y1]);
  if (milled.side === 'top') lines.push([x0, y0, x1, y0]);
  if (milled.side === 'bottom') lines.push([x0, y1, x1, y1]);
  return lines;
}

/** The boards with the colours and milling they are to be drawn with. */
export function paint(boards: Board[], finish: Finish | undefined): Board[] {
  if (!finish && !boards.some((b) => b.milling || b.surface)) return boards;
  return boards.map((board) => {
    if (board.hardware) return board;
    const surface =
      board.material === 'carcass'
        ? ((board.drawer && finish?.drawer) || finish?.body)
        : board.material === 'front'
          ? (board.surface ?? finish?.front)
          : undefined;
    const milled = millingOf(board, finish);
    if (!surface && !milled) return board;
    return {
      ...board,
      ...(surface && { colour: surface.colour, boardKind: surface.kind }),
      ...(milled && { milled }),
    };
  });
}
