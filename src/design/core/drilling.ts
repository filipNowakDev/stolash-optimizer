// Where the boards of a box are drilled (docs/PRD-designer.md section 8). Pure.
//
// Holes are worked out from where the boards stand, in the box's own
// coordinates. The offsets in DRILLING are common practice, not a standard:
// check them against the workshop's before drilling.
import { handleHoles } from './fronts';
import { hingeOf, type Axis, type Board, type Face } from './cabinet';
import { MERIVOBOX } from './blum';
import { LEGRABOX, legraboxRunner, readLegraboxName } from './legrabox';
import { readUltraboxName, ULTRABOX } from './rejs';
import { beyondChart, doorWeight, hingeCount } from './hinges';

export const JOINTS = ['confirmat', 'confirmatDowel'] as const;
export type Joint = (typeof JOINTS)[number];

export const DRILLING = {
  /** For M4 handle screws, through the front. */
  handle: { d: 5 },
  /**
   * For a multi-spindle drill: holes along a joint stand 32 apart from one
   * another, the first 37 from the edge set against the fence.
   */
  system32: { pitch: 32, first: 37 },
  /** Konfirmat 7 x 50: through one board, a pilot into the end of the other. */
  confirmat: { through: 7, pilot: 5, pilotDepth: 40 },
  /** Dowel 8 x 35. */
  dowel: { d: 8, faceDepth: 13, endDepth: 22 },
  /** Joints: from the ends of the joint line; a third fixing past `third`. */
  joint: { inset: 50, third: 400, beside: 32 },
  /** System 32 shelf pins: from the front and rear of the shelf; rows either side. */
  pin: { d: 5, depth: 12, inset: 37, step: 32 },
  /**
   * Room a hinge keeps, from its centre: to a drawer runner's screws, past a
   * shelf's faces, and from its plate screws to other holes at that depth. A
   * working allowance, not a figure from a catalogue.
   */
  clear: { runner: 40, shelf: 25, hole: 12, apart: 100, end: 60, reach: 300 },
  /** Blum CLIP top: cup centre from the door edge, screws beside it. */
  hinge: { cup: 35, cupDepth: 13, fromEdge: 22.5, screw: 2.5, screwAside: 22.5, screwIn: 9.5, fromEnd: 100 },
  /** Cross mounting plate: from the front of the side, two holes 32 apart. */
  plate: { d: 5, depth: 12, fromFront: 37, apart: 32 },
  /** MERIVOBOX, catalogue 2024/2025 pages 254-265 and 289. */
  merivobox: {
    front: { d: 10, depth: 12, up: 33.5, step: 32, high: 128, fromSide: 20.5 },
    back: { d: 2.5, depth: 10, fromSide: 11, fromTop: 10 },
    base: { d: 2.5, depth: 8, fromSide: 9, fromFront: 16 },
    /**
     * Runner 450 (40 kg): its screws from the front of the cabinet side
     * (assembly sheet MD-053/5 page 3, catalogue page 289), and above the floor
     * of the drawer's space (catalogue planning drawings, page 281). 5 mm holes
     * for system screws.
     */
    runner: {
      d: 5,
      depth: 12,
      up: 54,
      short: [37, 69, 197, 229],
      long: [37, 69, 261, 293],
      longFrom: 400,
    },
  },
} as const;

export type HoleKind =
  | 'confirmat'
  | 'pilot'
  | 'dowel'
  | 'pin'
  | 'cup'
  | 'cupScrew'
  | 'plate'
  | 'runner'
  | 'frontFix'
  | 'backFix'
  | 'baseFix'
  | 'handle';

export interface Hole {
  board: string;
  /** The face it is drilled into; an end or edge of the board for end holes. */
  face: Face;
  /** Its centre on that face, in box coordinates. */
  at: Record<Axis, number>;
  d: number;
  /** Null: right through. */
  depth: number | null;
  kind: HoleKind;
}

/** A line to mount something along, where hole heights are not given. */
export interface Mark {
  board: string;
  face: Face;
  /** Height of the line, and the distances from the front to mark on it. */
  y: number;
  fromFront: number[];
  kind: 'runner';
}

export interface Drilling {
  holes: Hole[];
  marks: Mark[];
  /** Doors hung on a fixed front, whose plates are not worked out. */
  unplaced: string[];
  /** Doors with a hinge no height could be found for clear of what is inside. */
  clashes: string[];
  /** Doors taller or heavier than the hinge chart covers. */
  heavy: string[];
  /** Shelf pins to buy. */
  pins: number;
}

const AXES: Axis[] = ['x', 'y', 'z'];
const CLOSE = 0.6;

const low = (b: Board, a: Axis) => b.position[a];
const high = (b: Board, a: Axis) => b.position[a] + b.size[a];
const round = (value: number) => Math.round(value * 10) / 10;
const plain = (b: Board) => !b.hardware && !b.tilt && !b.points;

/** A face of a board: which way, and where along that axis. */
const face = (axis: Axis, sign: 1 | -1) => `${sign > 0 ? '+' : '-'}${axis}` as Face;

const point = (values: Partial<Record<Axis, number>>) => ({
  x: round(values.x!),
  y: round(values.y!),
  z: round(values.z!),
});

/** Along a joint line: where the confirmats go, and where the dowels. */
export function alongJoint(length: number, joint: Joint, grid = false) {
  if (grid) return alongGrid(length, joint);
  const { inset, third, beside } = DRILLING.joint;
  const end = length < 3 * inset ? length / 4 : inset;
  const ends = [end, length - end];
  const middle = length > third ? [length / 2] : [];
  if (joint === 'confirmat') return { confirmats: [...ends, ...middle].sort((a, b) => a - b), dowels: [] };
  // Dowels beside the confirmats, where there is room for them.
  const room = length - 2 * (end + beside) > beside;
  return {
    confirmats: ends,
    dowels: room ? [end + beside, ...middle, length - end - beside] : [],
  };
}

/** The same, with every hole a whole number of spindles from the first. */
function alongGrid(length: number, joint: Joint) {
  const { pitch, first } = DRILLING.system32;
  let from: number = first;
  let steps = Math.floor((length - 2 * first) / pitch);
  // Too short for the fence distance at both ends: two spindles, centred.
  if (steps < 2) [from, steps] = [(length - pitch) / 2, 1];
  const at = (i: number) => from + i * pitch;
  const ends = [at(0), at(steps)];
  const middle = length > DRILLING.joint.third ? [at(Math.round(steps / 2))] : [];
  if (joint === 'confirmat')
    return { confirmats: [...ends, ...middle].sort((a, b) => a - b), dowels: [] };
  return {
    confirmats: ends,
    dowels: steps > 3 ? [at(1), ...middle, at(steps - 1)] : [],
  };
}

/** Boards fixed to each other end to face. */
const joinable = (b: Board) =>
  plain(b) &&
  !b.removable &&
  b.material === 'carcass' &&
  !['back', 'blind', 'plinth', 'drawerBottom', 'drawerBack'].includes(b.role);

function joints(boards: Board[], joint: Joint, grid: boolean): Hole[] {
  const holes: Hole[] = [];
  const parts = boards.filter(joinable);
  for (const through of parts) {
    const a = through.thicknessAxis;
    for (const end of parts) {
      const b = end.thicknessAxis;
      // The two of one drawer, or neither of a drawer.
      if (end === through || b === a || end.drawer !== through.drawer) continue;
      const sign =
        Math.abs(low(end, a) - high(through, a)) < CLOSE
          ? 1
          : Math.abs(high(end, a) - low(through, a)) < CLOSE
            ? -1
            : 0;
      // The whole thickness of the one has to land on the face of the other.
      if (!sign || low(end, b) < low(through, b) - CLOSE || high(end, b) > high(through, b) + CLOSE)
        continue;
      const c = AXES.find((axis) => axis !== a && axis !== b)!;
      const from = Math.max(low(end, c), low(through, c));
      const length = Math.min(high(end, c), high(through, c)) - from;
      if (length < 60) continue;

      const near = sign > 0 ? high(through, a) : low(through, a);
      const far = sign > 0 ? low(through, a) : high(through, a);
      const centre = low(end, b) + end.size[b] / 2;
      // On the grid, depths are counted from the front, which goes to the fence.
      const along32 = (along: number) => (grid && c === 'z' ? length - along : along);
      const at = (along: number, depthAt: number) =>
        point({ [a]: depthAt, [b]: centre, [c]: from + along32(along) });
      // A board against the far side leaves no way in for a screw.
      const blocked = parts.some(
        (other) =>
          other !== end &&
          other !== through &&
          Math.abs((sign > 0 ? high(other, a) : low(other, a)) - far) < CLOSE &&
          centre > low(other, b) &&
          centre < high(other, b),
      );
      const { confirmats, dowels } = alongJoint(length, joint, grid);
      const screws = blocked ? [] : confirmats;
      const pegs = blocked ? [...confirmats, ...dowels].sort((x, y) => x - y) : dowels;
      const { confirmat, dowel } = DRILLING;
      for (const along of screws) {
        holes.push(
          { board: through.id, face: face(a, -sign as 1 | -1), at: at(along, far), d: confirmat.through, depth: null, kind: 'confirmat' },
          { board: end.id, face: face(a, -sign as 1 | -1), at: at(along, near), d: confirmat.pilot, depth: confirmat.pilotDepth, kind: 'pilot' },
        );
      }
      for (let along of pegs) {
        // Not into a hole drilled from the other side.
        const taken = holes.some((h) => {
          if (h.board !== through.id || h.kind !== 'dowel') return false;
          return (
            Math.abs(h.at[c] - (from + along32(along))) < dowel.d &&
            Math.abs(h.at[b] - centre) < dowel.d
          );
        });
        if (taken) along += DRILLING.joint.beside;
        holes.push(
          { board: through.id, face: face(a, sign), at: at(along, near), d: dowel.d, depth: dowel.faceDepth, kind: 'dowel' },
          { board: end.id, face: face(a, -sign as 1 | -1), at: at(along, near), d: dowel.d, depth: dowel.endDepth, kind: 'dowel' },
        );
      }
    }
  }
  return holes;
}

/** Holes where each shelf stands, and with `adjust` one either side of them. */
function shelfPins(boards: Board[], grid: boolean, adjust: boolean) {
  const holes: Hole[] = [];
  let pins = 0;
  const { pin } = DRILLING;
  const uprights = boards.filter((b) => plain(b) && !b.drawer && b.thicknessAxis === 'x');
  for (const shelf of boards.filter((b) => plain(b) && b.removable && b.thicknessAxis === 'y')) {
    for (const side of uprights) {
      const sign =
        Math.abs(low(shelf, 'x') - high(side, 'x')) <= 3
          ? 1
          : Math.abs(low(side, 'x') - high(shelf, 'x')) <= 3
            ? -1
            : 0;
      const under = low(shelf, 'y') - pin.d / 2;
      if (!sign || under < low(side, 'y') || under > high(side, 'y')) continue;
      // On the grid both rows are measured from the front of the side, where the
      // hinge plates are, and stand a whole number of spindles apart.
      const front = grid ? high(side, 'z') - pin.inset : high(shelf, 'z') - pin.inset;
      const rear = low(shelf, 'z') + pin.inset;
      const { pitch } = DRILLING.system32;
      for (const z of [front, grid ? front - pitch * Math.floor((front - rear) / pitch) : rear])
        for (const row of adjust ? [-1, 0, 1] : [0]) {
          const y = under + row * pin.step;
          if (y <= low(side, 'y') || y >= high(side, 'y')) continue;
          if (row === 0) pins++;
          holes.push({
            board: side.id,
            face: face('x', sign),
            at: point({ x: sign > 0 ? high(side, 'x') : low(side, 'x'), y, z }),
            d: pin.d,
            depth: pin.depth,
            kind: 'pin',
          });
        }
    }
  }
  return { holes, pins };
}

/**
 * Whether a hinge centred at `y` on this face of a side is clear of drawer
 * runners, shelves and holes already there. `z` is where the plate screws go.
 */
function hingeFits(
  boards: Board[],
  found: Drilling,
  side: Board,
  inward: 1 | -1,
  z: number,
  y: number,
) {
  const { clear, plate } = DRILLING;
  const here = face('x', inward);
  const inner = inward > 0 ? high(side, 'x') : low(side, 'x');
  const onSide = found.holes.filter((h) => h.board === side.id);
  const runners = [
    ...onSide.filter((h) => h.kind === 'runner' && h.face === here).map((h) => h.at.y),
    ...found.marks.filter((m) => m.board === side.id && m.face === here).map((m) => m.y),
  ];
  if (runners.some((at) => Math.abs(y - at) < clear.runner)) return false;
  const shelves = boards.filter(
    (b) =>
      plain(b) &&
      !b.drawer &&
      b.thicknessAxis === 'y' &&
      Math.abs((inward > 0 ? low(b, 'x') : high(b, 'x')) - inner) <= 3 &&
      high(b, 'z') > z - clear.hole,
  );
  if (shelves.some((b) => y > low(b, 'y') - clear.shelf && y < high(b, 'y') + clear.shelf))
    return false;
  // Either face: a hole from behind a divider would meet this one.
  return onSide
    .filter((h) => h.depth !== null && Math.abs(h.at.z - z) < clear.hole)
    .every((h) =>
      [-plate.apart / 2, plate.apart / 2].every((half) => Math.abs(y + half - h.at.y) >= clear.hole),
    );
}

function hinges(boards: Board[], width: number, found: Drilling): Hole[] {
  const holes: Hole[] = [];
  const { hinge, plate, clear } = DRILLING;
  const sides = boards.filter(
    (b) => plain(b) && !b.drawer && b.thicknessAxis === 'x' && b.material === 'carcass',
  );
  for (const door of boards.filter((b) => plain(b) && b.role === 'door')) {
    const left = hingeOf(door, width) === 'left';
    const edge = left ? low(door, 'x') : high(door, 'x');
    const inward = left ? 1 : -1;
    const weight = doorWeight(door);
    // Heights set by hand replace the chart's count and the even spread.
    const manual = (door.hingeAt ?? []).filter((at) => Number.isFinite(at)).sort((a, b) => a - b);
    const n = manual.length > 0 ? manual.length : hingeCount(door.size.y, weight, door.size.x);
    if (beyondChart(door.size.y, weight)) found.heavy.push(door.id);
    const first = low(door, 'y') + hinge.fromEnd;
    const step = n > 1 ? (door.size.y - 2 * hinge.fromEnd) / (n - 1) : 0;
    const rear = low(door, 'z');
    const inner = (side: Board) => (left ? high(side, 'x') : low(side, 'x'));
    const placed: number[] = [];
    for (let i = 0; i < n; i++) {
      const ideal = manual.length > 0 ? low(door, 'y') + manual[i]! : first + i * step;
      // The upright whose inner face is nearest the hinged edge.
      const side = door.onFixed
        ? undefined
        : sides
            .filter(
              (s) =>
                low(s, 'y') < ideal &&
                high(s, 'y') > ideal &&
                Math.abs(inner(s) - edge) <= s.size.x + 8,
            )
            .sort((p, q) => Math.abs(inner(p) - edge) - Math.abs(inner(q) - edge))[0];
      // A door inside the carcass moves the plate back by its own thickness.
      const inset = side && high(door, 'z') <= high(side, 'z') + CLOSE ? door.size.z : 0;
      const z = side ? high(side, 'z') - plate.fromFront - inset : 0;

      // The nearest height to the even one that is clear of everything inside.
      let y = ideal;
      if (side) {
        const free = (at: number) =>
          at >= low(door, 'y') + clear.end &&
          at <= high(door, 'y') - clear.end &&
          placed.every((other) => Math.abs(at - other) >= clear.apart) &&
          hingeFits(boards, found, side, inward as 1 | -1, z, at);
        // A height chosen by hand is kept; it is reported if something is in the way.
        const offsets =
          manual.length > 0
            ? []
            : Array.from({ length: clear.reach }, (_, k) => k + 1).flatMap((k) => [k, -k]);
        const move = [0, ...offsets].find((k) => free(ideal + k));
        if (move === undefined) {
          if (!found.clashes.includes(door.id)) found.clashes.push(door.id);
        } else y = ideal + move;
      }
      placed.push(y);

      const cup = edge + inward * hinge.fromEdge;
      const drill = (x: number, at: number, d: number, depth: number, kind: HoleKind) =>
        holes.push({ board: door.id, face: '-z', at: point({ x, y: at, z: rear }), d, depth, kind });
      drill(cup, y, hinge.cup, hinge.cupDepth, 'cup');
      for (const aside of [-hinge.screwAside, hinge.screwAside])
        drill(cup + inward * hinge.screwIn, y + aside, hinge.screw, hinge.cupDepth, 'cupScrew');

      if (!side) continue;
      for (const half of [-plate.apart / 2, plate.apart / 2])
        holes.push({
          board: side.id,
          face: face('x', inward as 1 | -1),
          at: point({ x: inner(side), y: y + half, z }),
          d: plate.d,
          depth: plate.depth,
          kind: 'plate',
        });
    }
    if (door.onFixed) found.unplaced.push(door.id);
  }
  return holes;
}

/** Holes and marks for drawers: bought MERIVOBOX parts, and where runners go. */
function drawers(boards: Board[], found: Drilling) {
  const uprights = boards.filter((b) => plain(b) && !b.drawer && b.thicknessAxis === 'x');
  const ids = [...new Set(boards.flatMap((b) => (b.drawer ? [b.drawer] : [])))];
  const { front, back, base: under, runner } = DRILLING.merivobox;

  for (const id of ids) {
    const own = boards.filter((b) => b.drawer === id);
    const base = own.find((b) => b.role === 'drawerBottom');
    if (!base) continue;
    const metal = own.find((b) => b.role === 'drawerSide' && b.hardware);
    const merivo = metal && /MERIVOBOX ([NMKE])\b.*NL (\d+)/.exec(metal.name ?? '');
    const ultra = readUltraboxName(metal?.name);
    const lego = readLegraboxName(metal?.name);
    const bought = merivo || ultra || lego;
    // From the cabinet side to the base's edge, and from the space's floor to the base.
    const half = merivo
      ? MERIVOBOX.widthLess / 2
      : ultra
        ? ULTRABOX.baseLess / 2
        : lego
          ? LEGRABOX.baseLess / 2
          : 13;
    const walls = own.filter((b) => b.role === 'drawerSide');
    // The inside faces of the cabinet at this drawer.
    const left = bought ? low(base, 'x') - half : Math.min(...walls.map((w) => low(w, 'x'))) - half;
    const right = bought ? high(base, 'x') + half : Math.max(...walls.map((w) => high(w, 'x'))) + half;
    const baseAbove = lego
      ? LEGRABOX.heights[lego.height].baseAbove
      : ultra
        ? ULTRABOX.baseAbove
        : MERIVOBOX.baseAbove;
    const floor = bought ? low(base, 'y') - baseAbove : low(base, 'y');
    const mid = bought
      ? floor
      : (Math.min(...walls.map((w) => low(w, 'y'))) + Math.max(...walls.map((w) => high(w, 'y')))) / 2;
    const length = merivo ? Number(merivo[2]) : (ultra?.length ?? lego?.length ?? 0);
    // Where the runner screws go from the front of the side, and how high.
    const rail = ULTRABOX.runner;
    const depths = lego
      ? legraboxRunner(lego.load, lego.length)
      : merivo
      ? [...(length >= runner.longFrom ? runner.long : runner.short)]
      : ultra
        ? [
            base.inner ? rail.firstInner : rail.first,
            (base.inner ? rail.firstInner : rail.first) +
              (length >= rail.longFrom ? rail.apart.long : rail.apart.short),
          ]
        : [];
    const heights = lego
      ? [LEGRABOX.screw]
      : ultra
        ? [...rail.rows[ultra.sync ? 'sync' : 'plain']]
        : [runner.up];

    for (const [x, sign] of [
      [left, 1],
      [right, -1],
    ] as const) {
      const side = uprights.find(
        (s) =>
          Math.abs((sign > 0 ? high(s, 'x') : low(s, 'x')) - x) <= 1 &&
          low(s, 'y') <= mid + 1 &&
          high(s, 'y') > mid,
      );
      if (!side) continue;
      if (!bought)
        // Board box runners differ by maker: only their line is given.
        found.marks.push({ board: side.id, face: face('x', sign), y: round(mid), fromFront: [], kind: 'runner' });
      // The runner of a drawer set back behind a door goes back with it.
      const set = base.inner ? Math.max(0, high(side, 'z') - high(base, 'z')) : 0;
      for (const up of heights)
        for (const back of depths)
          found.holes.push({
            board: side.id,
            face: face('x', sign),
            at: point({ x, y: floor + up, z: high(side, 'z') - set - back }),
            d: lego ? LEGRABOX.drill.runner.d : runner.d,
            depth: lego ? LEGRABOX.drill.runner.depth : runner.depth,
            kind: 'runner',
          });
    }
    if (lego) {
      // The board front of an outer drawer: EXPANDO brackets, 14 from each cabinet wall.
      const panel = own.find((b) => b.role === 'drawerFront');
      const { d, depth, fromWall } = LEGRABOX.drill.front;
      if (panel)
        for (const x of [left + fromWall, right - fromWall])
          for (const up of LEGRABOX.heights[lego.height].front)
            found.holes.push({
              board: panel.id,
              face: '-z',
              at: point({ x, y: floor + up, z: low(panel, 'z') }),
              d,
              depth,
              kind: 'frontFix',
            });
      // The back and base holes of a LEGRABOX are not worked out yet.
      continue;
    }
    if (ultra) {
      // The board front of an outer drawer; inner ones have the bought metal front.
      const panel = own.find((b) => b.role === 'drawerFront');
      const { first, steps, d, depth, fromSide } = ULTRABOX.front;
      if (panel) {
        const rows: number[] = [first[ultra.sync ? 'sync' : 'plain']];
        for (const step of steps[ultra.height]) rows.push(rows.at(-1)! + step);
        for (const x of [left + fromSide, right - fromSide])
          for (const up of rows)
            found.holes.push({
              board: panel.id,
              face: '-z',
              at: point({ x, y: low(panel, 'y') + up, z: low(panel, 'z') }),
              d,
              depth,
              kind: 'frontFix',
            });
      }
    }
    // Only MERIVOBOX has its back and base holes worked out.
    if (!merivo) continue;

    const height = merivo[1] as 'N' | 'M' | 'K' | 'E';
    const panel = own.find((b) => b.role === 'drawerFront');
    if (panel) {
      const rows = [front.up, front.up + front.step];
      if (height === 'E') rows.push(front.up + front.step + front.high);
      for (const x of [left + front.fromSide, right - front.fromSide])
        for (const up of rows)
          found.holes.push({
            board: panel.id,
            face: '-z',
            at: point({ x, y: floor + up, z: low(panel, 'z') }),
            d: front.d,
            depth: front.depth,
            kind: 'frontFix',
          });
    }
    const rear = own.find((b) => b.role === 'drawerBack');
    if (rear) {
      const rows = { N: [0], M: [0, 32], K: [0, 32, 64], E: [0, 32, 96, 128] }[height];
      for (const x of [low(rear, 'x') + back.fromSide, high(rear, 'x') - back.fromSide])
        for (const down of rows)
          found.holes.push({
            board: rear.id,
            face: '+z',
            at: point({ x, y: high(rear, 'y') - back.fromTop - down, z: high(rear, 'z') }),
            d: back.d,
            depth: back.depth,
            kind: 'backFix',
          });
    }
    const apart = length <= 300 ? 128 : 256;
    for (const x of [low(base, 'x') + under.fromSide, high(base, 'x') - under.fromSide])
      for (const z of [high(base, 'z') - under.fromFront, high(base, 'z') - under.fromFront - apart])
        found.holes.push({
          board: base.id,
          face: '-y',
          at: point({ x, y: low(base, 'y'), z }),
          d: under.d,
          depth: under.depth,
          kind: 'baseFix',
        });
  }
}

/** Everything to drill in a box of this width, joined as chosen. */
export function drill(
  boards: Board[],
  width: number,
  joint: Joint,
  grid = false,
  /** Shelf holes above and below as well, to move shelves later. */
  adjust = false,
): Drilling {
  const shelves = shelfPins(boards, grid, adjust);
  const found: Drilling = { holes: [], marks: [], unplaced: [], clashes: [], heavy: [], pins: shelves.pins };
  found.holes.push(...joints(boards, joint, grid), ...shelves.holes);
  // Runners go in before hinges, which then keep clear of them.
  drawers(boards, found);
  found.holes.push(...hinges(boards, width, found));
  for (const front of boards)
    for (const hole of handleHoles(front, width))
      found.holes.push({
        board: front.id,
        face: '+z',
        at: point({ x: hole.x, y: hole.y, z: front.position.z + front.size.z }),
        d: DRILLING.handle.d,
        depth: null,
        kind: 'handle',
      });
  return found;
}
