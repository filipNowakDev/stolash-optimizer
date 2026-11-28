// Board to part (docs/PRD-designer.md section 5). Pure.
import { round } from '../../core/numbers';
import type { Edge, Edges, Part } from '../../core/types';
import { HAS_GRAIN, type Axis, type Board, type BoardRole, type Face, type MaterialSlot } from './cabinet';

export interface Names {
  roles: Record<BoardRole, string>;
  materials: Record<MaterialSlot, string>;
}

export interface DesignedPart extends Part {
  /** The boards this part stands for. */
  boardIds: string[];
}

const AXES: Axis[] = ['x', 'y', 'z'];
const DECIMALS = 1;

function toPart(board: Board, names: Names): Part {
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
    if (board.banded.includes(face)) edges[edge] = { label: null, thickness: null };
  }
  return {
    name: names.roles[board.role],
    material: names.materials[board.material],
    thickness: board.size[board.thicknessAxis],
    length: round(board.size[board.grainAxis], DECIMALS),
    width: round(board.size[across], DECIMALS),
    quantity: 1,
    edges,
  };
}

/** Identical boards become one part with a quantity. */
export function toParts(boards: Board[], names: Names): DesignedPart[] {
  const parts = new Map<string, DesignedPart>();
  for (const board of boards) {
    const part = toPart(board, names);
    const key = JSON.stringify(part);
    const same = parts.get(key);
    if (same) {
      same.quantity++;
      same.boardIds.push(board.id);
    } else parts.set(key, { ...part, boardIds: [board.id] });
  }
  return [...parts.values()];
}

export const grainLocks = (names: Names): Record<string, boolean> =>
  Object.fromEntries(
    (Object.keys(HAS_GRAIN) as MaterialSlot[]).map((slot) => [names.materials[slot], HAS_GRAIN[slot]]),
  );
