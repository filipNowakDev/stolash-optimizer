// A job seen board type by board type: one material in one thickness. Pure.
import { WHOLE, type Board } from './boards';
import type { Result } from './job';
import { compareRows } from './order';

export const typeKey = (material: string, thickness: number | null) =>
  JSON.stringify([material, thickness]);

export interface BoardType {
  key: string;
  material: string;
  thickness: number | null;
  /** Its boards, in the order of the layout. */
  boards: Board[];
  /** Its lines of the strip order. */
  rows: Result['rows'];
  /** Its strips, with their numbers in the whole job from nought. */
  strips: { strip: Result['strips'][number]; index: number }[];
  /** Elements delivered cut to size. */
  whole: Result['exceptions'];
  /** Parts that are on no list: too long, too wide or without width. */
  uncovered: Result['exceptions'];
}

/** By material, the thicker first. */
export function boardTypes(result: Result): BoardType[] {
  const found = new Map<string, BoardType>();
  const of = (material: string, thickness: number | null) => {
    const key = typeKey(material, thickness);
    const type = found.get(key) ?? {
      key,
      material,
      thickness,
      boards: [],
      rows: [],
      strips: [],
      whole: [],
      uncovered: [],
    };
    found.set(key, type);
    return type;
  };
  for (const board of result.boards) of(board.material, board.thickness).boards.push(board);
  for (const row of result.rows) of(row.material, row.thickness).rows.push(row);
  result.strips.forEach((strip, index) =>
    of(strip.material, strip.thickness).strips.push({ strip, index }),
  );
  for (const item of result.exceptions) {
    const type = of(item.part.material, item.part.thickness);
    (WHOLE.includes(item.reason) ? type.whole : type.uncovered).push(item);
  }
  for (const type of found.values()) type.rows.sort(compareRows);
  return [...found.values()].sort(
    (a, b) => a.material.localeCompare(b.material) || (b.thickness ?? 0) - (a.thickness ?? 0),
  );
}

/** Boards of one type wanted as they come, uncut. */
export interface WholeBoards {
  material: string;
  thickness: number | null;
  count: number;
}

/** A result as it is ordered. */
export type Ordered = Result & { wholeBoards?: WholeBoards[] };

/**
 * What is left to order cut once some types are bought as whole boards: no strips
 * of theirs and no elements cut to size. What nothing covers stays listed.
 */
export function orderedOnly(result: Result, selfCut: string[]): Ordered {
  if (selfCut.length === 0) return result;
  const ordered = (item: { material: string; thickness: number | null }) =>
    !selfCut.includes(typeKey(item.material, item.thickness));
  const wholeBoards = boardTypes(result)
    .filter((type) => selfCut.includes(type.key) && type.boards.length > 0)
    .map(({ material, thickness, boards }) => ({ material, thickness, count: boards.length }));
  return {
    ...result,
    wholeBoards,
    rows: result.rows.filter(ordered),
    exceptions: result.exceptions.filter((e) => !WHOLE.includes(e.reason) || ordered(e.part)),
  };
}
