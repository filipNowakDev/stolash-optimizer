// The plinth (cokół) hiding the legs of boxes that stand together. Pure.
import { sidesToFloor, type Board } from './cabinet';
import type { Composition, ResolvedBox } from './composition';
import { turn } from './frame';

export const PLINTH_SIDES = ['front', 'left', 'right', 'back'] as const;
export type PlinthSide = (typeof PLINTH_SIDES)[number];

export interface Plinth {
  sides: PlinthSide[];
  /** How far the ends and back stand back; the front offset is each box's own. */
  setback: number;
  /** Longer runs are cut into equal pieces that fit a sheet. */
  maxLength: number;
}

export const NO_PLINTH: Readonly<Plinth> = { sides: [], setback: 50, maxLength: 2750 };

/** Boxes that have legs and stand on the floor. */
export const onLegs = (resolved: ResolvedBox[]) =>
  resolved.filter((r) => r.valid && r.legs > 0 && Math.abs(r.position.y) < 0.5);

/** A box seen in the direction it faces: its own left to right and rear to front. */
interface Standing {
  position: { x: number; z: number };
  size: { x: number; z: number };
  legs: number;
  box: ResolvedBox['box'];
}

function facing({ box, position, frame, legs }: ResolvedBox): Standing {
  const at = frame ? turn(frame.offset, -frame.angle) : position;
  return {
    position: { x: at.x, z: at.z },
    size: { x: box.params.W, z: box.params.D },
    legs,
    box,
  };
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.5;
const front = (r: Standing) => r.position.z + r.size.z;
const back = (r: Standing) => r.position.z;
/** The face of the front plinth. */
const toe = (r: Standing) => front(r) - r.box.params.plinthSetback;
const end = (r: Standing) => r.position.x + r.size.x;

/** Neighbours that belong to one stretch, from left to right. */
function group(boxes: Standing[], joins: (last: Standing, next: Standing) => boolean) {
  const groups: Standing[][] = [];
  for (const box of boxes) {
    const current = groups.at(-1);
    if (current && joins(current.at(-1)!, box)) current.push(box);
    else groups.push([box]);
  }
  return groups;
}

/**
 * The plinth's boards, where they stand in the composition. Each run of boxes
 * facing one way, touching side by side with legs of one height, gets its own;
 * along the front and back a run is broken again where the depth steps. A box
 * whose sides reach the floor has its own plinth board, and gets none here.
 */
export function plinthBoards(composition: Composition, resolved: ResolvedBox[]): Board[] {
  const { sides, setback, maxLength } = composition.plinth ?? NO_PLINTH;
  const has = (side: PlinthSide) => sides.includes(side);
  const boards: Board[] = [];

  let angle = 0;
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
        ...(angle && { frame: { angle, offset: { x: 0, y: 0, z: 0 } } }),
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

  const angles = new Map<number, ResolvedBox[]>();
  for (const r of onLegs(resolved).filter((r) => !sidesToFloor(r.box.params))) {
    const turned = r.frame?.angle ?? 0;
    angles.set(turned, [...(angles.get(turned) ?? []), r]);
  }
  const runs = [...angles].flatMap(([turned, boxes]) => {
    const seen = boxes.map(facing).sort((a, b) => a.position.x - b.position.x);
    return group(
      seen,
      (last, next) =>
        next.position.x <= end(last) + 1 &&
        same(last.legs, next.legs) &&
        // Turned boxes may line up across and still stand far apart.
        next.position.z < front(last) &&
        front(next) > last.position.z,
    ).map((run) => ({ turned, run }));
  });
  for (const { turned, run } of runs) {
    angle = turned;
    const first = run[0]!;
    const last = run.reduce((a, b) => (end(b) > end(a) ? b : a));
    const height = first.legs;
    const T = first.box.params.Tf;
    const left = first.position.x;
    const right = end(last);
    const floored = onLegs(resolved)
      .filter((r) => (r.frame?.angle ?? 0) === turned && sidesToFloor(r.box.params))
      .map(facing);
    // An end against sides that reach the floor does not show.
    const atLeft = has('left') && !floored.some((r) => same(end(r), left));
    const atRight = has('right') && !floored.some((r) => same(r.position.x, right));

    for (const side of ['front', 'back'] as const) {
      if (!has(side)) continue;
      const face = side === 'front' ? toe : back;
      const stretches = group(run, (a, b) => same(face(a), face(b)));
      stretches.forEach((stretch, i) => {
        const from = i === 0 ? left + (atLeft ? setback : 0) : stretch[0]!.position.x;
        const to =
          i === stretches.length - 1
            ? right - (atRight ? setback : 0)
            : stretches[i + 1]![0]!.position.x;
        const z = side === 'front' ? face(stretch[0]!) - T : face(stretch[0]!) + setback;
        add('x', from, to, z, height, T);
      });
    }
    // The ends fit between the front and the back.
    for (const [side, box, x] of [
      ['left', first, left + setback],
      ['right', last, right - setback - T],
    ] as const) {
      if (side === 'left' ? !atLeft : !atRight) continue;
      add(
        'z',
        back(box) + (has('back') ? setback + T : 0),
        has('front') ? toe(box) - T : front(box),
        x,
        height,
        T,
      );
    }
  }
  return boards;
}
