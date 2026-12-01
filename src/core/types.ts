// Domain model (PRD sections 8-13). All lengths are millimeters.

export type Edge = 'left' | 'right' | 'top' | 'bottom';

export type ReasonId =
  | 'badDimension'
  | 'badQuantity'
  | 'unknownEdge'
  | 'nonPositiveWidth'
  | 'widthExceedsBoard'
  | 'longerThanBoard'
  | 'adjacentEdges'
  | 'finishedPart'
  | 'mixedEdgeProducts'
  | 'narrowEnds'
  /** Only in the version where the wholesaler makes every cut: a part laid straight on a board. */
  | 'allByWholesaler';

export type StripFlag = 'short' | 'narrow' | 'doubled' | 'acrossGrain' | 'trimTight';

/** How parts are put on strips. Strips go on boards the same way for all. */
export const ALGORITHMS = ['highs', 'optimized', 'ffd'] as const;
export type Algorithm = (typeof ALGORITHMS)[number];

export interface BoardSize {
  length: number;
  width: number;
}

export interface Settings {
  algorithm: Algorithm;
  maxLength: number;
  maxWidth: number;
  /** Materials sold in another size than the usual, by name. */
  boardSizes?: Record<string, BoardSize>;
  sawKerf: number;
  trimAllowance: number;
  /**
   * Order narrower than the file by the banding. Off by default: the wholesaler
   * mills the edge by that amount before gluing.
   */
  subtractEdge: boolean;
  /** The wholesaler trims one long edge of each board first, a cut of the board's length. */
  trimBoardEdge: boolean;
  defaultEdgeThickness: number;
  /** null until the user edits it; the UI then generates it from locale and thickness. */
  defaultEdgeLabel: string | null;
  minStripWidth: number;
  /** Order a poorly filled strip shorter than the board. */
  shortStrips: boolean;
  shortStripRatio: number;
  orderDecimals: number;
  /** Put narrower parts on wider strips when that orders less material. */
  fitNarrower: boolean;
  /** A leftover with both sides at least this long counts as reusable. */
  minOffcut: number;
  // Prices (PRD section 13a). All include VAT, as on the wholesaler's invoice, in złoty.
  /** One board, unless its material has a price of its own. */
  priceBoard: number;
  /** Per material name, for a material that costs other than the usual. */
  boardPrices?: Record<string, number>;
  /** Per meter the wholesaler cuts. */
  priceCutting: number;
  /** Per meter of edge banding: the work. */
  priceBanding: number;
  /** Per meter of edge tape: the material. */
  priceTape: number;
  /** Tape bought over the banded length, in percent. */
  tapeAllowance: number;
  /** In percent. */
  vat: number;
  /** Meters are billed rounded up to a whole meter, as on the invoice. */
  billWholeMeters: boolean;
}

/** null means "take it from settings", so a settings change applies to parsed parts. */
export interface EdgeProduct {
  label: string | null;
  thickness: number | null;
}

export type Edges = Partial<Record<Edge, EdgeProduct>>;

export interface Part {
  name: string;
  material: string;
  thickness: number | null;
  length: number;
  width: number;
  quantity: number;
  edges: Edges;
  /** Which file or design it came from, when there are several. */
  source?: string;
}

/** null is the default edge label, resolved at render time. */
export type EdgeLabel = string | null;

/** A part that can go on a strip, already oriented. */
export interface Candidate {
  part: Part;
  pieceLength: number;
  /** Rounded to orderDecimals. */
  boardWidth: number;
  /** undefined for an unbanded strip. */
  edgeL1: EdgeLabel | undefined;
  /** undefined when at most L1 is banded. */
  edgeL2: EdgeLabel | undefined;
  edgeThickness: number;
  /** Ripped across the board to keep the grain, so no longer than the board is wide. */
  crossCut: boolean;
}

export interface PartException {
  part: Part;
  reason: ReasonId;
}

export interface StripPiece {
  name: string;
  length: number;
  /** Board width of the part. Less than the strip width means the shop rips it. */
  width: number;
}

export interface Strip {
  groupKey: string;
  material: string;
  thickness: number | null;
  edgeL1: EdgeLabel | undefined;
  edgeL2: EdgeLabel | undefined;
  stripWidth: number;
  crossCut: boolean;
  orderLength: number;
  pieces: StripPiece[];
  usedLength: number;
  offcut: number;
  flags: StripFlag[];
}
