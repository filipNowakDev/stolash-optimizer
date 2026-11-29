// What a box is made of and how it looks (docs/PRD-designer.md section 8). Pure.
import type { Board } from './cabinet';

export const KINDS = ['chipboard', 'blockboard', 'mdf'] as const;
export type Kind = (typeof KINDS)[number];

/** What is milled into the face of a front. */
export const PATTERNS = ['smooth', 'frame', 'ribbed', 'lines'] as const;
export type Pattern = (typeof PATTERNS)[number];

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
}

/** A surface left out is not decided: the part list names it only by its use. */
export interface Finish {
  body?: Surface;
  front?: FrontSurface;
}

/** Common decors to start from; the names come from the interface language. */
export const DECORS = [
  { id: 'white', colour: '#f2f1ec', grain: false },
  { id: 'cashmere', colour: '#cdbfae', grain: false },
  { id: 'grey', colour: '#a4a8ad', grain: false },
  { id: 'graphite', colour: '#4a4d52', grain: false },
  { id: 'black', colour: '#2b2b2d', grain: false },
  { id: 'sonoma', colour: '#d5bf99', grain: true },
  { id: 'artisan', colour: '#b8915f', grain: true },
  { id: 'walnut', colour: '#6e4a32', grain: true },
] as const;

/** Laminated chipboard takes no milling. */
export const patternOf = (front: FrontSurface | undefined): Pattern =>
  front && front.kind !== 'chipboard' ? front.pattern : 'smooth';

/** The boards that open or face the room, and so carry the milled pattern. */
export const isFace = (board: Board) =>
  board.role === 'door' || board.role === 'drawerFront' || board.role === 'blind';

/** The boards with the colours and patterns they are to be drawn with. */
export function paint(boards: Board[], finish: Finish | undefined): Board[] {
  if (!finish) return boards;
  const pattern = patternOf(finish.front);
  return boards.map((board) => {
    const surface =
      board.material === 'carcass'
        ? finish.body
        : board.material === 'front'
          ? finish.front
          : undefined;
    if (!surface || board.hardware) return board;
    return {
      ...board,
      colour: surface.colour,
      ...(pattern !== 'smooth' && isFace(board) && { pattern }),
    };
  });
}
