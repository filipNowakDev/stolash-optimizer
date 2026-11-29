// Rotation as seen in the three flat views. Pure.
import type { Axis } from './cabinet';

export type ViewName = 'front' | 'side' | 'top';
export const VIEW_NAMES: ViewName[] = ['front', 'side', 'top'];

export type Vector = Record<Axis, number>;

/** What points right and up in each view, and towards the viewer: [axis, sign]. */
export const VIEW_AXES: Record<ViewName, Record<'right' | 'up' | 'out', [Axis, 1 | -1]>> = {
  front: { right: ['x', 1], up: ['y', 1], out: ['z', 1] },
  side: { right: ['z', 1], up: ['y', 1], out: ['x', -1] },
  top: { right: ['x', 1], up: ['z', -1], out: ['y', 1] },
};

/** A turn about the middle of a board, in degrees clockwise as seen in a view. */
export interface Tilt {
  view: ViewName;
  angle: number;
}

/** A direction turned clockwise as seen in the view. */
export function rotate(v: Vector, { view, angle }: Tilt): Vector {
  const {
    right: [r, rSign],
    up: [u, uSign],
  } = VIEW_AXES[view];
  const radians = (angle * Math.PI) / 180;
  // Quarter turns stay exact.
  const exact = (value: number) => (Math.abs(value - Math.round(value)) < 1e-12 ? Math.round(value) : value);
  const [cos, sin] = [exact(Math.cos(radians)), exact(Math.sin(radians))];
  const [right, up] = [rSign * v[r], uSign * v[u]];
  return {
    ...v,
    [r]: rSign * (right * cos + up * sin),
    [u]: uSign * (up * cos - right * sin),
  };
}
