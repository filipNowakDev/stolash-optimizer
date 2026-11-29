// The plinth (cokół) hiding the legs of boxes that stand together. Pure.
//
// It follows the outline of all those boxes taken together, seen from above, so
// nothing ends up inside, and corners come out clean whichever way boxes face.
import type { Surface } from './finish';
import { PANEL_SIDES, sidePanels } from './panels';
import { sidesToFloor, type Board, type Vector } from './cabinet';
import type { Composition, ResolvedBox } from './composition';
import { corners, toWorld, turn } from './frame';

export const PLINTH_SIDES = ['front', 'left', 'right', 'back'] as const;
export type PlinthSide = (typeof PLINTH_SIDES)[number];

export interface Plinth {
  sides: PlinthSide[];
  /** How far the ends and back stand back; the front offset is each box's own. */
  setback: number;
  /** Longer runs are cut into equal pieces that fit a sheet. */
  maxLength: number;
  /** Absent: as the fronts of the boxes it covers. */
  surface?: Surface;
}

export const NO_PLINTH: Readonly<Plinth> = { sides: [], setback: 50, maxLength: 2750 };

/** Anything shorter is left out, mm. */
const SHORTEST = 30;
/**
 * Faces closer than this are taken as one line: a door's thickness, or a box a
 * little deeper than its neighbour, should not put a jog in the plinth.
 */
const SAME_LINE = 70;
/** Room left between the back of the plinth and a leg, mm. */
const LEG_GAP = 10;
/** A leg further out than this belongs to another part of the outline. */
const LEG_REACH = 200;

/** Boxes that have legs and stand on the floor. */
export const onLegs = (resolved: ResolvedBox[]) =>
  resolved.filter((r) => r.valid && r.legs > 0 && Math.abs(r.position.y) < 0.5);

/** A face of the outline, and the order the boards are listed in. */
const FACINGS = ['front', 'back', 'left', 'right'] as const;
type Facing = (typeof FACINGS)[number];
/** By quarter turns of a box: where its front faces. */
const TURNED: Facing[] = ['front', 'right', 'back', 'left'];

const NORMAL: Record<Facing, { axis: 'x' | 'z'; sign: 1 | -1 }> = {
  front: { axis: 'z', sign: 1 },
  back: { axis: 'z', sign: -1 },
  left: { axis: 'x', sign: -1 },
  right: { axis: 'x', sign: 1 },
};
const facingOf = (axis: 'x' | 'z', sign: number): Facing =>
  axis === 'x' ? (sign > 0 ? 'right' : 'left') : sign > 0 ? 'front' : 'back';

/** A box on the floor plan, square to the lines of its group. */
interface Foot {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  front: Facing;
  /** It stands on legs; otherwise its sides reach the floor and it has its own plinth. */
  legged: boolean;
  height: number;
  T: number;
  setback: number;
  /** Faces a side panel covers down to the floor, so that no plinth goes there. */
  covered: Facing[];
}

/** One side of one cell of the plan that has nothing beyond it. */
interface Edge {
  facing: Facing;
  /** The cell it belongs to: across x, down z. */
  i: number;
  j: number;
  foot: Foot;
  chosen: boolean;
  setback: number;
}

interface Piece {
  facing: Facing;
  from: number;
  to: number;
  /** The face of the board. */
  face: number;
  height: number;
  T: number;
  /** Whether the cut end at `from`, and at `to`, is left in sight. */
  shownFrom: boolean;
  shownTo: boolean;
}

/** The values, with those close together made one. */
function lines(values: number[]) {
  const list: number[] = [];
  for (const value of [...values].sort((a, b) => a - b))
    if (list.length === 0 || value - list.at(-1)! >= SAME_LINE) list.push(value);
  const snap = (value: number) => list.findLast((line) => line <= value + 1e-6)!;
  return { list, snap };
}

/** The pieces round one group of boxes that are square to each other. */
function around(feet: Foot[], plinth: Plinth): Piece[] {
  const has = (side: PlinthSide) => plinth.sides.includes(side);
  const xs = lines(feet.flatMap((f) => [f.x0, f.x1]));
  const zs = lines(feet.flatMap((f) => [f.z0, f.z1]));
  const snapped = feet.map((f) => ({
    ...f,
    x0: xs.snap(f.x0),
    x1: xs.snap(f.x1),
    z0: zs.snap(f.z0),
    z1: zs.snap(f.z1),
  }));
  /** The box over a cell of the grid those lines make. */
  const cell = (i: number, j: number): Foot | undefined => {
    const x = (xs.list[i]! + xs.list[i + 1]!) / 2;
    const z = (zs.list[j]! + zs.list[j + 1]!) / 2;
    return snapped.find((f) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);
  };
  const step = (facing: Facing) => {
    const { axis, sign } = NORMAL[facing];
    return axis === 'x' ? { i: sign, j: 0 } : { i: 0, j: sign };
  };

  const edges = new Map<string, Edge>();
  const key = (facing: Facing, i: number, j: number) => `${facing}:${i}:${j}`;
  for (let i = 0; i < xs.list.length - 1; i++)
    for (let j = 0; j < zs.list.length - 1; j++) {
      const foot = cell(i, j);
      if (!foot) continue;
      for (const facing of FACINGS) {
        const out = step(facing);
        if (cell(i + out.i, j + out.j)) continue;
        // "Front" means every box's front, whichever way it is turned; the other
        // choices mean that side of the whole.
        const isFront = foot.front === facing;
        const chosen =
          foot.legged &&
          !foot.covered.includes(facing) &&
          ((isFront && has('front')) || (facing !== 'front' && has(facing)));
        edges.set(key(facing, i, j), {
          facing,
          i,
          j,
          foot,
          chosen,
          setback: !chosen ? 0 : isFront ? foot.setback : plinth.setback,
        });
      }
    }
  // The end of a box in line with fronts carries their plinth on.
  if (has('front'))
    for (const edge of edges.values()) {
      if (edge.facing !== 'front' || edge.chosen || !edge.foot.legged) continue;
      for (const by of [-1, 1]) {
        let next = edges.get(key('front', edge.i + by, edge.j));
        while (next && !(next.chosen && next.foot.front === 'front'))
          next = edges.get(key('front', next.i + by, next.j));
        if (!next) continue;
        edge.chosen = true;
        edge.setback = next.setback;
        break;
      }
    }

  /** Where the face of an edge's board lies, set back into the boxes. */
  const faceOf = (edge: Edge) => {
    const { axis, sign } = NORMAL[edge.facing];
    const list = axis === 'x' ? xs.list : zs.list;
    const index = axis === 'x' ? edge.i : edge.j;
    return list[index + (sign > 0 ? 1 : 0)]! - sign * edge.setback;
  };
  const alike = (a: Edge, b: Edge) =>
    a.chosen === b.chosen &&
    a.setback === b.setback &&
    a.foot.height === b.foot.height &&
    a.foot.T === b.foot.T;

  const pieces: Piece[] = [];
  for (const edge of edges.values()) {
    if (!edge.chosen) continue;
    const across = NORMAL[edge.facing].axis;
    const along = across === 'z' ? { i: 1, j: 0 } : { i: 0, j: 1 };
    const beside = (e: Edge, by: number) =>
      edges.get(key(e.facing, e.i + by * along.i, e.j + by * along.j));
    const before = beside(edge, -1);
    // Each stretch once, from its first cell.
    if (before && alike(before, edge)) continue;
    let last = edge;
    for (let next = beside(last, 1); next && alike(next, last); next = beside(next, 1)) last = next;

    /** Where the board stops at one end of its stretch, and whether that end shows. */
    const end = ({ i, j, facing }: Edge, e: 1 | -1): { at: number; shown: boolean } => {
      /** Against a box or another board. */
      const hidden = (at: number) => ({ at, shown: false });
      const list = across === 'z' ? xs.list : zs.list;
      const vertex = list[(across === 'z' ? i : j) + (e > 0 ? 1 : 0)]!;
      const out = step(facing);
      const onwards = { i: i + e * along.i, j: j + e * along.j };
      const diagonal = { i: onwards.i + out.i, j: onwards.j + out.j };
      // The outline turns outwards round an inner corner, inwards round an outer one.
      const inner = !!cell(diagonal.i, diagonal.j);
      if (!inner && cell(onwards.i, onwards.j)) return hidden(vertex);
      const turned = edges.get(
        key(
          facingOf(across === 'z' ? 'x' : 'z', inner ? -e : e),
          ...((inner ? [diagonal.i, diagonal.j] : [i, j]) as [number, number]),
        ),
      );
      if (!turned) return hidden(vertex);
      const corner = faceOf(turned);
      // Open to the side at an outer corner, unless a panel stands there.
      if (!turned.chosen)
        return { at: corner, shown: !inner && !turned.foot.covered.includes(turned.facing) };
      // Front and back run through the corner; the others butt into them.
      if (across === 'z')
        return inner ? hidden(corner + e * turned.foot.T) : { at: corner, shown: true };
      return hidden(inner ? corner : corner - e * turned.foot.T);
    };
    const [start, stop] = [end(edge, -1), end(last, 1)];
    pieces.push({
      facing: edge.facing,
      from: start.at,
      to: stop.at,
      shownFrom: start.shown,
      shownTo: stop.shown,
      face: faceOf(edge),
      height: edge.foot.height,
      T: edge.foot.T,
    });
  }
  return pieces;
}

/** A point of the composition as a group turned by `angle` sees it. */
const seenAt = (point: Vector, angle: number) => turn(point, -angle);

/** The finish the plinth takes: that of the first box it covers which has one. */
export const plinthFinish = (resolved: ResolvedBox[]) => {
  const front = onLegs(resolved).find((r) => r.box.finish?.front)?.box.finish?.front;
  return front ? { front: { ...front, pattern: 'smooth' as const } } : undefined;
};

/** The outline's pieces, by the angle of the group they go round. */
function piecesOf(plinth: Plinth, resolved: ResolvedBox[]): Map<number, Piece[]> {
  if (plinth.sides.length === 0) return new Map();
  const groups = new Map<number, Foot[]>();
  for (const { box, origin, frame, legs } of onLegs(resolved)) {
    const turned = frame?.angle ?? 0;
    const angle = Math.round((turned % 90) * 1000) / 1000;
    const { W, D, Tf, plinthSetback } = box.params;
    // The carcass, in the group's own directions: doors stand proud of it.
    const points = corners(W, D, 0).map((c) =>
      seenAt(toWorld(c, frame ?? { angle: 0, offset: origin }), angle),
    );
    const quarter = Math.round((turned - angle) / 90);
    const x = points.map((p) => p.x);
    const z = points.map((p) => p.z);
    const foot: Foot = {
      x0: Math.min(...x),
      x1: Math.max(...x),
      z0: Math.min(...z),
      z1: Math.max(...z),
      front: TURNED[quarter % 4]!,
      // Its left side faces three quarter turns on from its front, its right one.
      covered: PANEL_SIDES.filter((side) => box.panels?.[side]?.toFloor).map(
        (side) => TURNED[(quarter + (side === 'left' ? 3 : 1)) % 4]!,
      ),
      legged: !sidesToFloor(box.params),
      height: legs,
      T: Tf,
      setback: plinthSetback,
    };
    groups.set(angle, [...(groups.get(angle) ?? []), foot]);
  }
  return new Map(
    [...groups].map(([angle, feet]) => {
      const panels = panelPlans(onLegs(resolved), angle);
      return [angle, around(feet, plinth).flatMap((piece) => cut(piece, panels))];
    }),
  );
}

type Range = [number, number];

/** Where the panels that reach the floor stand, as a group turned by `angle` sees them. */
function panelPlans(resolved: ResolvedBox[], angle: number): Record<'x' | 'z', Range>[] {
  return resolved.flatMap((r) =>
    sidePanels(r.boards, r.box.params, r.box.panels)
      .filter((b) => r.box.panels?.[b.id === 'panel-left' ? 'left' : 'right']?.toFloor)
      .map(({ position: p, size: s }) => {
        const frame = r.frame ?? { angle: 0, offset: r.origin };
        // The panel's own depth, which may go by the fronts already on the box.
        const depth = r.boards.find((b) => b.role === 'endPanel' && b.position.x === p.x)?.size.z ?? s.z;
        const points = corners(s.x, depth, 0).map((c) =>
          seenAt(toWorld({ x: p.x + c.x, y: 0, z: c.z }, frame), angle),
        );
        const range = (axis: 'x' | 'z'): Range => {
          const values = points.map((point) => point[axis]);
          return [Math.min(...values), Math.max(...values)];
        };
        return { x: range('x'), z: range('z') };
      }),
  );
}

/** What is left of a piece of plinth once the panels standing in its line are taken out. */
function cut(piece: Piece, panels: Record<'x' | 'z', Range>[]): Piece[] {
  const { axis: across, sign } = NORMAL[piece.facing];
  const along = across === 'x' ? 'z' : 'x';
  const [low, high] = [piece.face, piece.face - sign * piece.T].sort((a, b) => a - b) as Range;
  return panels
    .filter((panel) => panel[across][1] > low + 0.5 && panel[across][0] < high - 0.5)
    .reduce(
      (left, panel) =>
        left.flatMap((p) => {
          const [from, to] = panel[along];
          if (to <= p.from + 0.5 || from >= p.to - 0.5) return [p];
          return [
            { ...p, to: from, shownTo: false },
            { ...p, from: to, shownFrom: false },
          ].filter((part) => part.to - part.from >= SHORTEST);
        }),
      [piece],
    );
}

/**
 * The boxes with any leg that would stand in the plinth or out in front of it
 * moved back behind it: a box places its legs knowing nothing of its neighbours.
 */
export function tuckLegs(composition: Composition, resolved: ResolvedBox[]): ResolvedBox[] {
  const groups = piecesOf(composition.plinth ?? NO_PLINTH, resolved);
  return resolved.map((r) => {
    const turned = r.frame?.angle ?? 0;
    const angle = Math.round((turned % 90) * 1000) / 1000;
    const pieces = groups.get(angle);
    if (!pieces || r.legs === 0 || Math.abs(r.position.y) >= 0.5) return r;
    const frame = r.frame ?? { angle: 0, offset: r.origin };
    const boards = r.boards.map((board) => {
      if (board.role !== 'leg') return board;
      const { position: p, size } = board;
      const points = corners(size.x, size.z, 0).map((c) =>
        seenAt(toWorld({ x: p.x + c.x, y: 0, z: p.z + c.z }, frame), angle),
      );
      const range = (axis: 'x' | 'z') => {
        const values = points.map((point) => point[axis]);
        return [Math.min(...values), Math.max(...values)] as [number, number];
      };
      const at = { x: range('x'), z: range('z') };
      const move = { x: 0, y: 0, z: 0 };
      for (const { facing, from, to, face, T } of pieces) {
        const { axis: across, sign } = NORMAL[facing];
        const [low, high] = at[across === 'x' ? 'z' : 'x'];
        if (to - from < SHORTEST || high <= from || low >= to) continue;
        /** How far the leg reaches past the room behind the board. */
        const over = (sign > 0 ? at[across][1] : -at[across][0]) - (sign * face - T - LEG_GAP);
        if (over <= 0 || over > LEG_REACH) continue;
        move[across] -= sign * over;
        at[across] = [at[across][0] - sign * over, at[across][1] - sign * over];
      }
      if (!move.x && !move.z) return board;
      const own = turn(move, angle - turned);
      return { ...board, position: { x: p.x + own.x, y: p.y, z: p.z + own.z } };
    });
    return { ...r, boards };
  });
}

/**
 * The plinth's boards, where they stand in the composition. Boxes turned by
 * quarter turns from one another make one outline; those at another angle make
 * their own. A box whose sides reach the floor has its own plinth board, and
 * gets none here.
 */
export function plinthBoards(composition: Composition, resolved: ResolvedBox[]): Board[] {
  const plinth = composition.plinth ?? NO_PLINTH;
  const { maxLength } = plinth;
  if (!(maxLength > 0)) return [];

  const boards: Board[] = [];
  for (const [angle, found] of piecesOf(plinth, resolved)) {
    const pieces = found.sort(
      (a, b) => FACINGS.indexOf(a.facing) - FACINGS.indexOf(b.facing) || a.from - b.from,
    );
    for (const { facing, from, to, face, height, T, shownFrom, shownTo } of pieces) {
      const { axis: across, sign } = NORMAL[facing];
      const along = across === 'x' ? 'z' : 'x';
      const length = to - from;
      // A sliver left over at a corner is not worth cutting.
      if (!(length >= SHORTEST)) continue;
      const count = Math.ceil(length / maxLength - 1e-9);
      for (let i = 0; i < count; i++) {
        const position = { x: 0, y: 0, z: 0 };
        const size = { x: 0, y: height, z: 0 };
        position[along] = from + (i * length) / count;
        size[along] = length / count;
        position[across] = sign > 0 ? face - T : face;
        size[across] = T;
        boards.push({
          id: `plinth:${boards.length + 1}`,
          ...(angle && { frame: { angle, offset: { x: 0, y: 0, z: 0 } } }),
          role: 'plinth',
          material: 'front',
          ...(plinth.surface && { surface: plinth.surface }),
          position,
          size,
          thicknessAxis: across,
          grainAxis: along,
          // Only short ends, and only those in sight: not where boards butt.
          banded: [
            ...(i === 0 && shownFrom ? [`-${along}` as const] : []),
            ...(i === count - 1 && shownTo ? [`+${along}` as const] : []),
          ],
        });
      }
    }
  }
  return boards;
}
