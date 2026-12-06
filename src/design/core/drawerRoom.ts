// The room there is inside each drawer, to see what will fit. Pure.
import { MERIVOBOX } from './blum';
import type { Board } from './cabinet';

export interface DrawerRoom {
  drawer: string;
  /** Inside, from side to side and from back to front, mm. */
  width: number;
  depth: number;
  /** From the drawer's bottom up to the top of its sides. */
  sides: number;
  /**
   * From the drawer's bottom to whatever hangs over it: the next drawer or the
   * board above. What stands higher than this will not go in. Null when open.
   */
  clear: number | null;
}

const over = (from: number, to: number, board: Board, axis: 'x' | 'z') =>
  Math.min(to, board.position[axis] + board.size[axis]) - Math.max(from, board.position[axis]) > 1;

const round = (value: number) => Math.round(value * 10) / 10;

/** Every drawer, in the order its boards are listed. */
export function drawerRooms(boards: Board[]): DrawerRoom[] {
  const drawers = [...new Set(boards.flatMap((b) => (b.drawer ? [b.drawer] : [])))];
  return drawers.flatMap((drawer) => {
    const own = boards.filter((b) => b.drawer === drawer);
    const base = own.find((b) => b.role === 'drawerBottom');
    const walls = own.filter((b) => b.role === 'drawerSide').sort((a, b) => a.position.x - b.position.x);
    const [left, right] = [walls[0], walls.at(-1)];
    if (!base || !left || !right || left === right) return [];
    const floor = base.position.y + base.size.y;

    const x0 = Math.max(base.position.x, left.position.x + left.size.x);
    const x1 = Math.min(base.position.x + base.size.x, right.position.x);
    // The walls across: those nearer the back bound it behind, any other in front.
    const middle = base.position.z + base.size.z / 2;
    const across = own.filter((b) => b.role === 'drawerEnd' || b.role === 'drawerBack');
    const z0 = Math.max(
      base.position.z,
      ...across.filter((b) => b.position.z < middle).map((b) => b.position.z + b.size.z),
    );
    const z1 = Math.min(
      base.position.z + base.size.z,
      ...across.filter((b) => b.position.z > middle).map((b) => b.position.z),
    );

    // A BOXCAP makes the side higher than the metal one under it.
    const caps = own.filter((b) => b.item === 'boxcap');
    const tops = (caps.length > 0 ? caps : [left, right]).map((b) => b.position.y + b.size.y);

    const above = boards.filter(
      (b) =>
        b.drawer !== drawer &&
        !b.tilt &&
        b.position.y > floor + 1 &&
        over(x0, x1, b, 'x') &&
        over(z0, z1, b, 'z'),
    );
    return [
      {
        drawer,
        // Metal sides stand a little in over the base.
        // Only MERIVOBOX sides stand in over the base; ULTRABOX's inner faces are the back's width.
        width: round(x1 - x0 - (left.hardware && /MERIVOBOX/.test(left.name ?? '') ? 2 * MERIVOBOX.lip : 0)),
        depth: round(z1 - z0),
        sides: round(Math.min(...tops) - floor),
        clear: above.length > 0 ? round(Math.min(...above.map((b) => b.position.y)) - floor) : null,
      },
    ];
  });
}
