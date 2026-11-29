// Inner drawers that no longer fit between their setback and the back, as ones
// designed before it, which kept their runner. Pure.
import type { Board } from './cabinet';

/** The ids of the drawers behind doors that reach into the back. */
export function tooDeep(boards: Board[]): string[] {
  const back = Math.max(
    0,
    ...boards.filter((b) => b.role === 'back' && !b.drawer).map((b) => b.position.z + b.size.z),
  );
  return [
    ...new Set(
      boards.flatMap((b) =>
        b.inner && b.drawer && b.role === 'drawerSide' && b.position.z < back - 0.5 ? [b.drawer] : [],
      ),
    ),
  ];
}
