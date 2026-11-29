// Boxes put together (docs/PRD-designer.md section 8, phase 4). Pure.
//
// A composition holds its own copies of boxes. A box stands free or is attached
// to a face of another, and then follows it when sizes change.
import { outfitted, panelWidths } from './panels';
import { paint } from './finish';
import type { Box } from './box';
import { buildBox } from './box';
import { corners, normalAngle, plansOverlap, standing, toWorld, type Frame } from './frame';
import { legsOf } from './legs';
import type { Plinth } from './plinth';
import type { Axis, Board, Vector } from './cabinet';

export const SIDES = ['+x', '-x', '+y', '-y'] as const;
export type AttachSide = (typeof SIDES)[number];

export type Placement =
  | { kind: 'free'; position: Vector }
  /** `offset` shifts from the aligned place; along the side's own direction it is a gap. */
  | { kind: 'attached'; to: string; side: AttachSide; offset: Vector };

/** A box dimension taken from a parameter of the composition. */
export interface Link {
  parameter: string;
  offset: number;
}

export const LINKABLE = ['W', 'H', 'D', 'T', 'Tf', 'Tb'] as const;
export type Linkable = (typeof LINKABLE)[number];

export interface PlacedBox {
  /** Its own id; the box inside carries the same one. */
  id: string;
  box: Box;
  /** The library box it was copied from, for reference only. */
  sourceId?: string;
  placement: Placement;
  links: Partial<Record<Linkable, Link>>;
  /** Turned about the vertical, degrees; absent for square on. */
  angle?: number;
}

export interface Parameter {
  id: string;
  name: string;
  value: number;
}

export interface Composition {
  schemaVersion: 1;
  id: string;
  name: string;
  parameters: Parameter[];
  boxes: PlacedBox[];
  plinth?: Plinth;
}

export const newComposition = (id: string): Composition => ({
  schemaVersion: 1,
  id,
  name: '',
  parameters: [],
  boxes: [],
});

const ZERO: Vector = { x: 0, y: 0, z: 0 };
const AXES: Axis[] = ['x', 'y', 'z'];

/** The box with its linked dimensions filled in. */
export function linkedBox(composition: Composition, placed: PlacedBox): Box {
  const values = new Map(composition.parameters.map((p) => [p.id, p.value]));
  const params = { ...placed.box.params };
  for (const field of LINKABLE) {
    const link = placed.links[field];
    const value = link && values.get(link.parameter);
    if (value !== undefined) params[field] = value + link!.offset;
  }
  return { ...placed.box, params } as Box;
}

export interface ResolvedBox {
  placed: PlacedBox;
  box: Box;
  /** The rear left bottom corner. */
  /** The rear left bottom corner of the room it takes. */
  position: Vector;
  /** The upright room it takes: legs, fronts and turning included. */
  size: Vector;
  /** From the rear of the box to the face of whatever stands furthest forward. */
  depth: number;
  legs: number;
  /** Where a turned box's own coordinates are; absent when square on. */
  frame?: Frame;
  /** From `position`, or in `frame`, legs included; empty when it cannot be built. */
  boards: Board[];
  valid: boolean;
  /**
   * The rear left corner of the box itself, where its boards are measured from:
   * inside `position` by the width of a panel on its left.
   */
  origin: Vector;
}

/** Where every box is and what it is made of, with parameters applied. */
export function resolve(composition: Composition): ResolvedBox[] {
  const byId = new Map(composition.boxes.map((p) => [p.id, p]));
  const boxes = new Map(composition.boxes.map((p) => [p.id, linkedBox(composition, p)]));
  const positions = new Map<string, Vector>();
  const built = new Map([...boxes].map(([id, box]) => [id, buildBox(box)]));
  /** A door laid over the front stands proud of the box's own depth. */
  const reach = (id: string) =>
    Math.max(
      boxes.get(id)!.params.D,
      ...outfitted(built.get(id)!.boards ?? [], boxes.get(id)!).map((b) => b.position.z + b.size.z),
    );
  /** The box with its side panels, side by side. */
  const across = (id: string) => {
    const { left, right } = panelWidths(boxes.get(id)!.panels);
    return left + boxes.get(id)!.params.W + right;
  };
  const room = (placed: PlacedBox) => {
    const { H } = boxes.get(placed.id)!.params;
    const { width, depth } = standing(across(placed.id), reach(placed.id), placed.angle ?? 0, ZERO);
    return { x: width, y: H, z: depth };
  };

  const position = (placed: PlacedBox, seen: Set<string>): Vector => {
    const known = positions.get(placed.id);
    if (known) return known;
    const { placement } = placed;
    let result: Vector;
    if (placement.kind === 'free') result = placement.position;
    else {
      const other = byId.get(placement.to);
      // A broken chain leaves the box at the origin rather than failing.
      if (!other || seen.has(placement.to)) result = placement.offset;
      else {
        const base = position(other, new Set([...seen, placed.id]));
        const a = room(other);
        const b = room(placed);
        const { offset, side } = placement;
        result = {
          x:
            side === '+x'
              ? base.x + a.x + offset.x
              : side === '-x'
                ? base.x - b.x - offset.x
                : base.x + offset.x,
          y:
            side === '+y'
              ? base.y + a.y + offset.y
              : side === '-y'
                ? base.y - b.y - offset.y
                : base.y + offset.y,
          z: base.z + offset.z,
        };
      }
    }
    positions.set(placed.id, result);
    return result;
  };

  return composition.boxes.map((placed) => {
    const box = boxes.get(placed.id)!;
    const result = built.get(placed.id)!;
    const { legs } = box.params;
    const { left } = panelWidths(box.panels);
    const depth = reach(placed.id);
    const stands = result.boards
      ? paint([...outfitted(result.boards, box), ...legsOf(box.params)], box.finish)
      : [];
    const at = position(placed, new Set([placed.id]));
    const stood = placed.angle ? standing(across(placed.id), depth, placed.angle, at).frame : undefined;
    const inside = { x: left, y: 0, z: 0 };
    const turned = stood && { ...stood, offset: toWorld(inside, stood) };
    return {
      placed,
      box,
      position: at,
      size: room(placed),
      depth,
      legs,
      ...(turned && { frame: turned }),
      boards: stands.map((board) => shift(board, { x: 0, y: legs, z: 0 })),
      valid: result.errors.length === 0 && !!result.boards,
      origin: turned?.offset ?? { x: at.x + left, y: at.y, z: at.z },
    };
  });
}

const shift = (board: Board, by: Vector): Board => ({
  ...board,
  ...(board.leaf && { leaf: shift(board.leaf, by) }),
  position: {
    x: board.position.x + by.x,
    y: board.position.y + by.y,
    z: board.position.z + by.z,
  },
  points: board.points?.map((point) => {
    const [u, w] = AXES.filter((a) => a !== board.thicknessAxis) as [Axis, Axis];
    return { ...point, u: point.u + by[u], w: point.w + by[w] };
  }),
});

/** Every board of the composition where it stands, ids kept apart by box. */
export function placedBoards(resolved: ResolvedBox[]): Board[] {
  return resolved.flatMap(({ placed, origin, frame, boards }) =>
    boards.map((board) => {
      const named = {
        ...board,
        id: `${placed.id}:${board.id}`,
        drawer: board.drawer && `${placed.id}:${board.drawer}`,
      };
      return frame ? { ...named, frame } : shift(named, origin);
    }),
  );
}

/** Where a box stands on the floor plan. */
export const planOf = ({ box, depth, origin, frame }: ResolvedBox) => {
  const { left, right } = panelWidths(box.panels);
  return corners(left + box.params.W + right, depth, 0).map((corner) =>
    toWorld({ ...corner, x: corner.x - left }, frame ?? { angle: 0, offset: origin }),
  );
};

/** Pairs of boxes that take the same space. */
export function boxOverlaps(resolved: ResolvedBox[]): [string, string][] {
  return resolved.flatMap((a, i) =>
    resolved
      .slice(i + 1)
      .filter(
        (b) =>
          Math.min(a.position.y + a.size.y, b.position.y + b.size.y) -
            Math.max(a.position.y, b.position.y) >
            1e-6 && plansOverlap(planOf(a), planOf(b)),
      )
      .map((b): [string, string] => [a.placed.id, b.placed.id]),
  );
}

/** Turns a box about the vertical. Its rear left corner of the room it takes stays. */
export function setAngle(composition: Composition, id: string, angle: number): Composition {
  return replace(composition, id, ({ angle: _, ...placed }) => {
    const turned = normalAngle(angle);
    return turned ? { ...placed, angle: turned } : placed;
  });
}

/** The box and every box that follows it, directly or through others. */
export function followers(composition: Composition, id: string): Set<string> {
  const result = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const placed of composition.boxes) {
      if (
        placed.placement.kind === 'attached' &&
        result.has(placed.placement.to) &&
        !result.has(placed.id)
      ) {
        result.add(placed.id);
        grew = true;
      }
    }
  }
  return result;
}

const replace = (composition: Composition, id: string, change: (p: PlacedBox) => PlacedBox) => ({
  ...composition,
  boxes: composition.boxes.map((p) => (p.id === id ? change(p) : p)),
});

/** Attaches a box to a side of another. Refused where that would go in a circle. */
export function attach(
  composition: Composition,
  id: string,
  to: string,
  side: AttachSide,
  offset: Vector = ZERO,
): Composition {
  if (followers(composition, id).has(to)) return composition;
  return replace(composition, id, (p) => ({
    ...p,
    placement: { kind: 'attached', to, side, offset },
  }));
}

/** Stands a box free where it is, or where told. */
export function detach(composition: Composition, id: string, position?: Vector): Composition {
  const at = position ?? resolve(composition).find((r) => r.placed.id === id)?.position;
  return at
    ? replace(composition, id, (p) => ({ ...p, placement: { kind: 'free', position: at } }))
    : composition;
}

/** Removes a box. Those attached to it stay where they are. */
export function removeBox(composition: Composition, id: string): Composition {
  const resolved = resolve(composition);
  const freed = composition.boxes
    .filter((p) => p.placement.kind === 'attached' && p.placement.to === id)
    .reduce(
      (result, p) =>
        detach(result, p.id, resolved.find((r) => r.placed.id === p.id)!.position),
      composition,
    );
  return { ...freed, boxes: freed.boxes.filter((p) => p.id !== id) };
}

/** Puts a copy of a box to the right of everything, on the floor. */
export function addBox(
  composition: Composition,
  box: Box,
  id: string,
  sourceId?: string,
): Composition {
  const right = resolve(composition).reduce(
    (most, r) => Math.max(most, r.position.x + r.size.x),
    0,
  );
  // A copy: nothing is shared with the library or with other placings.
  const copy = { ...(JSON.parse(JSON.stringify(box)) as Box), id };
  const placed: PlacedBox = {
    id,
    box: copy,
    ...(sourceId && { sourceId }),
    placement: { kind: 'free', position: { x: right, y: 0, z: 0 } },
    links: {},
  };
  const next = { ...composition, boxes: [...composition.boxes, placed] };
  // Beside the box it was put next to, and following it.
  const neighbour = resolve(composition).find(
    (r) => r.position.x + r.size.x === right && r.position.y === 0,
  );
  return neighbour ? attach(next, id, neighbour.placed.id, '+x') : next;
}

/**
 * Changes a box's own design, keeping its place and identity. A linked size that
 * was changed is the box's own from then on.
 */
export function editBox(composition: Composition, id: string, box: Box): Composition {
  return replace(composition, id, (p) => {
    const before = linkedBox(composition, p).params;
    const links = Object.fromEntries(
      Object.entries(p.links).filter(
        ([field]) => box.params[field as Linkable] === before[field as Linkable],
      ),
    );
    return { ...p, links, box: { ...box, id } };
  });
}

/**
 * Where a box dragged to `x`, `y` comes to rest: against a face of another box
 * within `snap`, and attached to it, or free (and on the floor if that is near).
 */
export function drop(
  composition: Composition,
  id: string,
  x: number,
  y: number,
  snap: number,
): Composition {
  const resolved = resolve(composition);
  const own = resolved.find((r) => r.placed.id === id);
  if (!own) return composition;
  const excluded = followers(composition, id);
  const { x: w, y: h } = own.size;
  let best: { distance: number; to: string; side: AttachSide; offset: Vector } | null = null;

  for (const other of resolved) {
    if (excluded.has(other.placed.id)) continue;
    const { position: p, size: s } = other;
    for (const side of SIDES) {
      const along = side.endsWith('x') ? 'x' : 'y';
      // Where the box would be, touching that side and level with it.
      const target =
        along === 'x'
          ? { x: side === '+x' ? p.x + s.x : p.x - w, y: p.y }
          : { x: p.x, y: side === '+y' ? p.y + s.y : p.y - h };
      const gap = along === 'x' ? Math.abs(x - target.x) : Math.abs(y - target.y);
      if (gap > snap) continue;
      // The faces have to be somewhere beside each other.
      const touching =
        along === 'x'
          ? y < p.y + s.y + snap && y + h > p.y - snap
          : x < p.x + s.x + snap && x + w > p.x - snap;
      if (!touching) continue;
      const slide = along === 'x' ? y - target.y : x - target.x;
      const level = Math.abs(slide) <= snap;
      const shift = level ? 0 : Math.round(slide);
      const distance = gap + (level ? 0 : snap);
      if (!best || distance < best.distance)
        best = {
          distance,
          to: other.placed.id,
          side,
          offset: { x: along === 'y' ? shift : 0, y: along === 'x' ? shift : 0, z: 0 },
        };
    }
  }
  if (best) return attach(composition, id, best.to, best.side, best.offset);
  return detach(composition, id, {
    x: Math.round(x),
    y: Math.abs(y) <= snap ? 0 : Math.round(y),
    z: own.position.z,
  });
}

/**
 * Where a box dragged about the floor to `x`, `z` comes to rest. Its faces catch
 * on the wall and on other boxes within `snap`. Against the side of one it is
 * attached to it; a stacked box stays on its support while still over it.
 */
export function dropOnPlan(
  composition: Composition,
  id: string,
  x: number,
  z: number,
  snap: number,
): Composition {
  const resolved = resolve(composition);
  const own = resolved.find((r) => r.placed.id === id);
  if (!own) return composition;
  const excluded = followers(composition, id);
  const others = resolved.filter((r) => !excluded.has(r.placed.id));
  const { x: w, z: d } = own.size;

  /** The closest of the places within reach, or where it was let go. */
  const caught = (at: number, places: number[]) => {
    const near = places
      .filter((p) => Math.abs(p - at) <= snap)
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    return near[0] ?? Math.round(at);
  };
  /** Only boxes somewhere near across the other direction count. */
  const beside = (axis: 'x' | 'z', from: number, length: number) =>
    others.filter(
      (r) =>
        from < r.position[axis] + r.size[axis] + snap && from + length > r.position[axis] - snap,
    );
  const places = (axis: 'x' | 'z', length: number, near: ResolvedBox[]) => [
    0,
    ...near.flatMap(({ position: p, size: s }) => [
      p[axis] + s[axis],
      p[axis] - length,
      p[axis],
      p[axis] + s[axis] - length,
    ]),
  ];
  const at = {
    x: caught(x, places('x', w, beside('z', z, d))),
    z: caught(z, places('z', d, beside('x', x, w))),
  };

  const over = (r: ResolvedBox, axis: 'x' | 'z', length: number) =>
    Math.min(at[axis] + length, r.position[axis] + r.size[axis]) -
      Math.max(at[axis], r.position[axis]) >
    0.5;
  const shifted = (to: ResolvedBox) => ({
    y: own.position.y - to.position.y,
    z: at.z - to.position.z,
  });

  const { placement } = own.placed;
  if (placement.kind === 'attached' && placement.side.endsWith('y')) {
    const support = others.find((r) => r.placed.id === placement.to);
    if (support && over(support, 'x', w) && over(support, 'z', d))
      return attach(composition, id, placement.to, placement.side, {
        x: at.x - support.position.x,
        y: placement.offset.y,
        z: at.z - support.position.z,
      });
  }
  for (const other of others) {
    const level =
      own.position.y < other.position.y + other.size.y &&
      own.position.y + own.size.y > other.position.y;
    if (!level || !over(other, 'z', d)) continue;
    const side =
      Math.abs(at.x - (other.position.x + other.size.x)) < 0.5
        ? '+x'
        : Math.abs(at.x + w - other.position.x) < 0.5
          ? '-x'
          : null;
    if (side)
      return attach(composition, id, other.placed.id, side, { x: 0, ...shifted(other) });
  }
  return detach(composition, id, { x: at.x, y: own.position.y, z: at.z });
}

export function addParameter(
  composition: Composition,
  id: string,
  name: string,
  value: number,
): Composition {
  return { ...composition, parameters: [...composition.parameters, { id, name, value }] };
}

export function changeParameter(
  composition: Composition,
  id: string,
  change: Partial<Omit<Parameter, 'id'>>,
): Composition {
  return {
    ...composition,
    parameters: composition.parameters.map((p) => (p.id === id ? { ...p, ...change } : p)),
  };
}

/** Deletes a parameter; linked fields keep the value they had. */
export function removeParameter(composition: Composition, id: string): Composition {
  return {
    ...composition,
    parameters: composition.parameters.filter((p) => p.id !== id),
    boxes: composition.boxes.map((placed) => {
      if (!LINKABLE.some((f) => placed.links[f]?.parameter === id)) return placed;
      const box = linkedBox(composition, placed);
      const links = Object.fromEntries(
        Object.entries(placed.links).filter(([, link]) => link.parameter !== id),
      );
      const params = { ...placed.box.params };
      for (const field of LINKABLE)
        if (placed.links[field]?.parameter === id) params[field] = box.params[field];
      return { ...placed, links, box: { ...placed.box, params } as Box };
    }),
  };
}

/** Links a dimension to a parameter, or frees it, keeping its present value. */
export function link(
  composition: Composition,
  id: string,
  field: Linkable,
  to: Link | null,
): Composition {
  return replace(composition, id, (placed) => {
    const current = linkedBox(composition, placed).params[field];
    const links = { ...placed.links };
    if (to) links[field] = to;
    else delete links[field];
    const params = { ...placed.box.params, [field]: current };
    return { ...placed, links, box: { ...placed.box, params } as Box };
  });
}

/** Sets a dimension of its own, which a link would otherwise override. */
export function setDimension(
  composition: Composition,
  id: string,
  field: Linkable,
  value: number,
): Composition {
  return replace(link(composition, id, field, null), id, (placed) => ({
    ...placed,
    box: { ...placed.box, params: { ...placed.box.params, [field]: value } } as Box,
  }));
}
