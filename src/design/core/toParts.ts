// Board to part (docs/PRD-designer.md section 5). Pure.
import { round } from '../../core/numbers';
import type { Edge, Edges, Part } from '../../core/types';
import { HAS_GRAIN, type Axis, type Board, type BoardRole, type Face, type MaterialSlot } from './cabinet';

export interface Names {
  /** Put before every part name: the box's name. */
  prefix?: string;
  /** Marks the name of a part that is not a rectangle. */
  shaped?: string;
  roles: Record<BoardRole, string>;
  materials: Record<MaterialSlot, string>;
  /** A board made of something other than its slot says, as a drawer's. */
  override?: (board: Board) => { material: string; bare: boolean } | undefined;
  /** Added to the name of a milled front. */
  milling?: (board: Board) => string | undefined;
  /** The panel glued onto a front, as a part of its own. */
  panel?: (board: Board) => Part | undefined;
  /** Materials that take no edge banding, as lacquered MDF. */
  unbanded?: MaterialSlot[];
  /** Where a chosen decor says otherwise than the slot. */
  grain?: Partial<Record<MaterialSlot, boolean>>;
  /** Grain of materials outside the slots, as panels, drawer boards and single fronts, by name. */
  panelGrain?: Record<string, boolean>;
}

export interface DesignedPart extends Part {
  /** The boards this part stands for. */
  boardIds: string[];
  /** The cutting outline of a shaped part. */
  shape?: ShapePoint[];
}

/** From the corner of the enclosing rectangle: x along the length, y along the width. */
export interface ShapePoint {
  x: number;
  y: number;
  band: boolean;
}

const AXES: Axis[] = ['x', 'y', 'z'];
const DECIMALS = 1;

function toPart(board: Board, names: Names): Part {
  const other = names.override?.(board);
  const bare = other ? other.bare : !!names.unbanded?.includes(board.material);
  const across = AXES.find((a) => a !== board.thicknessAxis && a !== board.grainAxis)!;
  const faces: [Edge, Face][] = [
    ['left', `-${across}`],
    ['right', `+${across}`],
    ['bottom', `-${board.grainAxis}`],
    ['top', `+${board.grainAxis}`],
  ];
  const edges: Edges = {};
  for (const [edge, face] of faces) {
    // null: the workshop's edge label and thickness apply.
    if (board.banded.includes(face) && !bare)
      edges[edge] = { label: null, thickness: null };
  }
  return {
    name:
      (names.prefix ?? '') +
      (board.name?.trim() || names.roles[board.role]) +
      (names.milling?.(board) ? ` (${names.milling(board)})` : ''),
    material: other?.material ?? names.materials[board.material],
    thickness: board.size[board.thicknessAxis],
    length: round(board.size[board.grainAxis], DECIMALS),
    width: round(board.size[across], DECIMALS),
    quantity: 1,
    edges,
  };
}

function shapeOf(board: Board): ShapePoint[] | undefined {
  if (!board.points) return undefined;
  const [u, w] = AXES.filter((a) => a !== board.thicknessAxis) as [Axis, Axis];
  const alongU = board.grainAxis === u;
  return board.points.map((p) => {
    const du = round(p.u - board.position[u], DECIMALS);
    const dw = round(p.w - board.position[w], DECIMALS);
    return { x: alongU ? du : dw, y: alongU ? dw : du, band: p.band };
  });
}

/** Identical boards become one part with a quantity. */
export function toParts(boards: Board[], names: Names): DesignedPart[] {
  const parts = new Map<string, DesignedPart>();
  const shapes: string[] = [];
  /** Alike parts are counted together. */
  const add = (part: Part, id: string, shape?: ShapePoint[]) => {
    const key = JSON.stringify([part, shape]);
    const same = parts.get(key);
    if (same) {
      same.quantity++;
      same.boardIds.push(id);
    } else parts.set(key, { ...part, boardIds: [id], ...(shape && { shape }) });
  };
  for (const board of boards) {
    if (board.hardware) continue;
    const part = toPart(board, names);
    const shape = shapeOf(board);
    if (shape) {
      // A letter per outline, so that a drawing can be matched to its rows.
      const outline = JSON.stringify(shape);
      if (!shapes.includes(outline)) shapes.push(outline);
      const letter = String.fromCharCode(65 + (shapes.indexOf(outline) % 26));
      part.name = `${part.name} (${names.shaped ?? 'shaped'} ${letter})`;
    }
    add(part, board.id, shape);
    const panel = names.panel?.(board);
    if (panel) add(panel, board.id);
  }
  return [...parts.values()];
}

export const grainLocks = (names: Names): Record<string, boolean> => ({
  ...names.panelGrain,
  ...Object.fromEntries(
    (Object.keys(HAS_GRAIN) as MaterialSlot[]).map((slot) => [
      names.materials[slot],
      names.grain?.[slot] ?? HAS_GRAIN[slot],
    ]),
  ),
});
