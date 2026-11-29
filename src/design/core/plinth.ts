// The plinth (cokół) hiding the legs of boxes that stand together. Pure.
import type { Board } from './cabinet';
import type { Composition, ResolvedBox } from './composition';

export const PLINTH_SIDES = ['front', 'left', 'right', 'back'] as const;
export type PlinthSide = (typeof PLINTH_SIDES)[number];

export interface Plinth {
  sides: PlinthSide[];
  /** How far it stands back from the faces of the boxes. */
  setback: number;
  /** Longer runs are cut into equal pieces that fit a sheet. */
  maxLength: number;
}

export const NO_PLINTH: Readonly<Plinth> = { sides: [], setback: 50, maxLength: 2750 };

/** Boxes that have legs and stand on the floor. */
export const onLegs = (resolved: ResolvedBox[]) =>
  resolved.filter((r) => r.valid && r.legs > 0 && Math.abs(r.position.y) < 0.5);

const same = (a: number, b: number) => Math.abs(a - b) < 0.5;
const front = (r: ResolvedBox) => r.position.z + r.size.z;
const back = (r: ResolvedBox) => r.position.z;
const end = (r: ResolvedBox) => r.position.x + r.size.x;

/** Neighbours that belong to one stretch, from left to right. */
function group(boxes: ResolvedBox[], joins: (last: ResolvedBox, next: ResolvedBox) => boolean) {
  const groups: ResolvedBox[][] = [];
  for (const box of boxes) {
    const current = groups.at(-1);
    if (current && joins(current.at(-1)!, box)) current.push(box);
    else groups.push([box]);
  }
  return groups;
}

/**
 * The plinth's boards, where they stand in the composition. Each run of boxes
 * touching side by side with legs of one height gets its own; along the front and
 * back a run is broken again where the depth steps.
 */
export function plinthBoards(composition: Composition, resolved: ResolvedBox[]): Board[] {
  const { sides, setback, maxLength } = composition.plinth ?? NO_PLINTH;
  const has = (side: PlinthSide) => sides.includes(side);
  const boards: Board[] = [];

  const add = (
    along: 'x' | 'z',
    from: number,
    to: number,
    at: number,
    height: number,
    thickness: number,
  ) => {
    const across = along === 'x' ? 'z' : 'x';
    const length = to - from;
    if (!(length > 0) || !(maxLength > 0)) return;
    const pieces = Math.ceil(length / maxLength - 1e-9);
    for (let i = 0; i < pieces; i++) {
      const position = { x: 0, y: 0, z: 0 };
      const size = { x: 0, y: height, z: 0 };
      position[along] = from + (i * length) / pieces;
      size[along] = length / pieces;
      position[across] = at;
      size[across] = thickness;
      boards.push({
        id: `plinth:${boards.length + 1}`,
        role: 'plinth',
        material: 'front',
        position,
        size,
        thicknessAxis: across,
        grainAxis: along,
        banded: [`-${along}`, `+${along}`, '-y', '+y'],
      });
    }
  };

  const standing = onLegs(resolved).sort((a, b) => a.position.x - b.position.x);
  const runs = group(
    standing,
    (last, next) => next.position.x <= end(last) + 1 && same(last.legs, next.legs),
  );
  for (const run of runs) {
    const first = run[0]!;
    const last = run.reduce((a, b) => (end(b) > end(a) ? b : a));
    const height = first.legs;
    const T = first.box.params.Tf;
    const left = first.position.x;
    const right = end(last);

    for (const side of ['front', 'back'] as const) {
      if (!has(side)) continue;
      const face = side === 'front' ? front : back;
      const stretches = group(run, (a, b) => same(face(a), face(b)));
      stretches.forEach((stretch, i) => {
        const from = i === 0 ? left + (has('left') ? setback : 0) : stretch[0]!.position.x;
        const to =
          i === stretches.length - 1
            ? right - (has('right') ? setback : 0)
            : stretches[i + 1]![0]!.position.x;
        const z = side === 'front' ? face(stretch[0]!) - setback - T : face(stretch[0]!) + setback;
        add('x', from, to, z, height, T);
      });
    }
    // The ends fit between the front and the back.
    for (const [side, box, x] of [
      ['left', first, left + setback],
      ['right', last, right - setback - T],
    ] as const) {
      if (!has(side)) continue;
      add(
        'z',
        back(box) + (has('back') ? setback + T : 0),
        front(box) - (has('front') ? setback + T : 0),
        x,
        height,
        T,
      );
    }
  }
  return boards;
}
