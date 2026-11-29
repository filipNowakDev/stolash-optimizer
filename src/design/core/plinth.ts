// The plinth (cokół) hiding the legs of boxes that stand together. Pure.
import { sidesToFloor, type Board, type Vector } from './cabinet';
import type { Composition, ResolvedBox } from './composition';
import { normalAngle, turn } from './frame';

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

/** Anything shorter is left out, mm. */
const SHORTEST = 30;

/** How far past the depth of its boxes a front piece may be taken to a corner. */
const REACH = 200;

/** The front pieces of one run, in the run's own direction. */
interface Front {
  angle: number;
  /** The middle of the run, in the composition. */
  centre: Vector;
  reach: number;
  /** `face` is the front of the board. */
  stretches: { from: number; to: number; face: number; height: number; T: number }[];
  /** Which ends of the run have been taken into a corner. */
  joined: { from: boolean; to: boolean };
}

/**
 * Where two runs stand at right angles, their front pieces are drawn out or cut
 * back to make one clean corner: the first runs through, the other butts into it.
 */
function joinCorners(fronts: Front[]) {
  fronts.forEach((a, i) => {
    for (const b of fronts.slice(i + 1)) {
      const apart = normalAngle(b.angle - a.angle);
      if (apart !== 90 && apart !== 270) continue;
      /** Which way along `a` the front of `b` faces, and the other way round. */
      const nb = apart === 90 ? 1 : -1;
      const na = -nb;
      const ahead = (from: Front, to: Front) => {
        const normal = turn({ x: 0, y: 0, z: 1 }, from.angle);
        return (
          (to.centre.x - from.centre.x) * normal.x + (to.centre.z - from.centre.z) * normal.z
        );
      };
      // An outer corner is one where each run lies behind the other.
      const inner = !(ahead(a, b) < 0 && ahead(b, a) < 0);
      for (const own of a.stretches) {
        for (const other of b.stretches) {
          if (!same(own.height, other.height)) continue;
          // Each front line, measured along the other run.
          const inA = other.face * nb;
          const inB = own.face * na;
          const endA = (nb > 0) === inner ? 'from' : 'to';
          const endB = (na > 0) === inner ? 'from' : 'to';
          const outwards = (end: 'from' | 'to') => (end === 'from' ? -1 : 1);
          // Through: out to the far face of the other. Butting: up to its near face.
          const toA = inner ? inA - nb * other.T : inA;
          const toB = inner ? inB : inB + outwards(endB) * -own.T;
          const fits = (
            run: Front,
            stretch: Front['stretches'][number],
            end: 'from' | 'to',
            value: number,
          ) =>
            !run.joined[end] &&
            stretch === run.stretches.at(end === 'from' ? 0 : -1) &&
            Math.abs(stretch[end] - value) <= Math.max(a.reach, b.reach) &&
            (end === 'from' ? stretch.to - value : value - stretch.from) > 0;
          if (!fits(a, own, endA, toA) || !fits(b, other, endB, toB)) continue;
          own[endA] = toA;
          other[endB] = toB;
          a.joined[endA] = true;
          b.joined[endB] = true;
        }
      }
    }
  });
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
    // A sliver left over at a corner is not worth cutting.
    if (!(length >= SHORTEST) || !(maxLength > 0)) return;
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
  const fronts: Front[] = [];
  const ends: { run: Front; end: 'from' | 'to'; place: Parameters<typeof add> }[] = [];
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

    const own: Front = {
      angle: turned,
      centre: turn(
        {
          x: (left + right) / 2,
          y: 0,
          z: (Math.min(...run.map(back)) + Math.max(...run.map(front))) / 2,
        },
        turned,
      ),
      reach: Math.max(...run.map((r) => r.size.z)) + REACH,
      stretches: [],
      joined: { from: false, to: false },
    };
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
        if (side === 'back') add('x', from, to, face(stretch[0]!) + setback, height, T);
        else own.stretches.push({ from, to, face: face(stretch[0]!), height, T });
      });
    }
    fronts.push(own);
    // The ends fit between the front and the back.
    for (const [side, box, x] of [
      ['left', first, left + setback],
      ['right', last, right - setback - T],
    ] as const) {
      if (side === 'left' ? !atLeft : !atRight) continue;
      ends.push({
        run: own,
        end: side === 'left' ? 'from' : 'to',
        place: [
          'z',
          back(box) + (has('back') ? setback + T : 0),
          has('front') ? toe(box) - T : front(box),
          x,
          height,
          T,
        ],
      });
    }
  }

  joinCorners(fronts);
  for (const run of fronts) {
    angle = run.angle;
    for (const { from, to, face, height, T } of run.stretches)
      add('x', from, to, face - T, height, T);
  }
  // An end that turned into a corner needs no end piece.
  for (const { run, end: which, place } of ends) {
    if (run.joined[which]) continue;
    angle = run.angle;
    add(...place);
  }
  return boards;
}
