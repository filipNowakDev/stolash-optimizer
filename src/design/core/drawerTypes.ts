// The kinds of drawer there are. Pure.
import { MERIVOBOX, MERIVOBOX_HEIGHTS, merivoboxName, type MerivoboxHeight } from './blum';
import { atBox, atFace, type CustomBoard, type Placing, type Ref } from './custom';
import type { DrawerType } from './drawerType';
import { withInnerFront } from './innerFront';
import {
  LEGRABOX,
  LEGRABOX_KINDS,
  legraboxName,
  type LegraboxKind,
  type LegraboxLoad,
} from './legrabox';
import {
  needsSync,
  ULTRABOX,
  ULTRABOX_HEIGHTS,
  ULTRABOX_LENGTHS,
  ultraboxName,
  type UltraboxHeight,
  type UltraboxMechanism,
} from './rejs';
import { withUltraboxFront } from './ultraboxFront';

export type { DrawerType, InnerFront } from './drawerType';

// The only place board box construction numbers live. Not yet confirmed by a workshop.
export const BOARD_BOX = {
  /** Taken by a runner between the box and each side of the compartment. */
  runner: 13,
  /** Under the box, from the bottom of its front or of the compartment. */
  below: 15,
  /** Over the box. */
  above: 25,
  /** Kept free behind the longest runner. */
  behind: 10,
  /** Runner lengths on sale. */
  lengths: [250, 300, 350, 400, 450, 500, 550, 600],
  /** Smallest side height worth making. */
  minHeight: 50,
};

/** A box of carcass board on side mounted runners, its thin bottom fixed underneath. */
const boardBox: DrawerType = {
  id: 'board',
  name: null,
  maker: null,
  lengths: BOARD_BOX.lengths,
  behind: BOARD_BOX.behind,
  below: BOARD_BOX.below,
  narrowest: (opening, { T, Td }) => opening - 2 * BOARD_BOX.runner - 2 * (Td || T),
  room: (_floor, ceiling, under, { Tb }) => ceiling - BOARD_BOX.above - under - Tb,
  minRoom: BOARD_BOX.minHeight,
  internal: true,
  innerFronts: [],
  build({ params: { Tb }, length, under, boxHeight, lower, upper, side, add }) {
    const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });
    // The runner length is what is on sale, so it does not stretch with the box.
    const depth: Placing = { from: { length }, to: atBox(1) };
    const walls: Placing = { from: lower(under + Tb), to: upper(under + Tb + boxHeight) };
    const [left, right] = [side('left', BOARD_BOX.runner), side('right', BOARD_BOX.runner)];
    const sideLeft = add('drawerSide', 'x', 'z', ['+y'], { x: at(left), y: walls, z: depth });
    const sideRight = add('drawerSide', 'x', 'z', ['+y'], {
      x: at(right, 'minus'),
      y: walls,
      z: depth,
    });
    const between: Placing = { from: atFace(sideLeft, 'max'), to: atFace(sideRight, 'min') };
    add('drawerEnd', 'z', 'x', ['+y'], { x: between, y: walls, z: at(atBox(1), 'minus') });
    add('drawerEnd', 'z', 'x', ['+y'], { x: between, y: walls, z: at(atBox(1, -length)) });
    add(
      'drawerBottom',
      'y',
      'x',
      [],
      { x: { from: left, to: right }, y: at(lower(under)), z: depth },
      'back',
    );
  },
};

/** Blum MERIVOBOX: bought metal sides, a wooden base and back. Numbers in blum.ts. */
const merivobox = (height: MerivoboxHeight): DrawerType => {
  const { back: backHeight, side: sideHeight, space, innerSpace, lengths } = MERIVOBOX.heights[height];
  const { thickness, widthLess, baseLess, depthMore, baseAbove, sideAbove } = MERIVOBOX;
  return {
    id: `merivobox-${height}`,
    name: `MERIVOBOX ${height}`,
    maker: 'Blum',
    lengths: [...lengths],
    behind: depthMore,
    below: baseAbove,
    narrowest: (opening) => opening - widthLess,
    room: (floor, ceiling, _under, _params, internal) =>
      ceiling - floor - (internal ? innerSpace : space),
    minRoom: 0,
    // Blum has no internal drawer of height N.
    internal: height !== 'N',
    // Only E takes a rail or a full front; M and K have a front piece alone.
    innerFronts: height === 'E' ? ['rail', 'full'] : [],
    build({ length, under, lower, side, add }) {
      const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });
      const width: Placing = {
        from: side('left', widthLess / 2),
        to: side('right', widthLess / 2),
      };
      // As the catalogue's planning drawings have it; the sizes are what gets cut.
      const base = lower(under);
      const high = (by: number): Placing => ({ from: base, to: { length: by } });
      const own = { thickness };
      add(
        'drawerBottom',
        'y',
        'x',
        [],
        { x: width, y: at(base), z: { from: { length: length - baseLess }, to: atBox(1) } },
        'carcass',
        own,
      );
      add(
        'drawerBack',
        'z',
        'x',
        ['+y'],
        { x: width, y: high(backHeight), z: at(atBox(1, -(length - baseLess)), 'minus') },
        'carcass',
        own,
      );
      // The metal sides, one drawn each side of the base.
      for (const hand of ['left', 'right'] as const) {
        add(
          'drawerSide',
          'x',
          'z',
          [],
          {
            x: at(side(hand, widthLess / 2 - 12), hand === 'left' ? 'plus' : 'minus'),
            // Its lower edge is below the base.
            y: { from: lower(under - (baseAbove - sideAbove)), to: { length: sideHeight } },
            z: { from: { length }, to: atBox(1) },
          },
          'carcass',
          { thickness: 12, hardware: true, name: merivoboxName(height, length) },
        );
      }
    },
    finishInternal: (custom, drawer, front, newId) =>
      withInnerFront(custom, drawer, height, front, newId),
  };
};

/**
 * REJS ULTRABOX: bought metal sides, a wooden base and back. Numbers in rejs.ts.
 * Soft close ones go behind a door too; push-open ones only in front.
 */
const ultrabox = (height: UltraboxHeight, mechanism: UltraboxMechanism): DrawerType => {
  const { thickness, baseLess, backLess, baseShort, baseAbove, sideThickness, depthMore, innerMore } =
    ULTRABOX;
  const push = mechanism === 'push';
  // Where it fits is told by the width: wider than the runner, push-open needs the synchronizer.
  const synced = (fit?: { opening: number; length: number }) =>
    push && !!fit && needsSync(fit.opening, fit.length);
  return {
    id: `ultrabox-${height}${push ? '-push' : ''}`,
    name: `ULTRABOX H=${height}${push ? ' push-open' : ''}`,
    maker: 'REJS',
    lengths: [...ULTRABOX_LENGTHS],
    behind: depthMore,
    innerBehind: innerMore,
    below: baseAbove,
    narrowest: (opening) => opening - baseLess,
    room: (floor, ceiling, _under, _params, _internal, fit) =>
      ceiling - floor - ULTRABOX.space[height][synced(fit) ? 'sync' : 'plain'],
    minRoom: 0,
    internal: !push,
    // The metal front is the only choice, with a rail over it from H=167.
    innerFronts: [],
    innerNote: 'fill.note.ultrabox',
    build({ length, opening, under, lower, side, add }) {
      const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });
      const wide = (less: number): Placing => ({
        from: side('left', less / 2),
        to: side('right', less / 2),
      });
      const base = lower(under);
      const own = { thickness };
      const long = length - baseShort;
      add('drawerBottom', 'y', 'x', [], {
        x: wide(baseLess),
        y: at(base),
        z: { from: { length: long }, to: atBox(1) },
      }, 'carcass', own);
      add('drawerBack', 'z', 'x', ['+y'], {
        x: wide(backLess),
        y: { from: base, to: { length: height } },
        z: at(atBox(1, -long), 'minus'),
      }, 'carcass', own);
      // The metal sides: their inner faces are the width of the back apart.
      const name = ultraboxName(height, length, mechanism, synced({ opening, length }));
      for (const hand of ['left', 'right'] as const) {
        add('drawerSide', 'x', 'z', [], {
          x: at(side(hand, backLess / 2 - sideThickness), hand === 'left' ? 'plus' : 'minus'),
          y: { from: base, to: { length: height } },
          z: { from: { length }, to: atBox(1) },
        }, 'carcass', { thickness: sideThickness, hardware: true, name });
      }
    },
    finishInternal: (custom, drawer, _front, newId) =>
      withUltraboxFront(custom, drawer, height, newId),
  };
};

/**
 * Blum LEGRABOX: bought metal sides, a wooden base and back. Numbers in
 * legrabox.ts. One type for each kind and load class (40 or 70 kg).
 */
const legrabox = ({ variant, height, lengths }: LegraboxKind, load: LegraboxLoad): DrawerType => {
  const { back: backHeight, side: sideHeight, above, inner, baseAbove } = LEGRABOX.heights[height];
  const { thickness, baseLess, backLess, baseShort, depthMore, sideThickness, sideIn, sideAbove, screw } =
    LEGRABOX;
  const kind = `${variant === 'standard' ? '' : `${variant} `}${height}`;
  return {
    id: `legrabox-${variant === 'standard' ? '' : `${variant}-`}${height}${load === 70 ? '-70' : ''}`,
    name: `LEGRABOX ${kind}${load === 70 ? ' 70 kg' : ''}`,
    maker: 'Blum',
    lengths: [...lengths[load]],
    behind: depthMore,
    below: baseAbove,
    narrowest: (opening) => opening - baseLess,
    // From the floor up: the runner screw, then the space above it.
    room: (floor, ceiling, _under, _params, internal) =>
      ceiling - floor - screw - (internal && inner !== null ? inner : above),
    minRoom: 0,
    // Blum makes no internal drawer of heights N and F.
    internal: inner !== null,
    // Nothing is chosen for the front of an internal drawer: it comes as a design element.
    innerFronts: [],
    innerNote: 'fill.note.noChoice',
    build({ length, under, lower, side, add }) {
      const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });
      const wide = (less: number): Placing => ({
        from: side('left', less / 2),
        to: side('right', less / 2),
      });
      const base = lower(under);
      const own = { thickness };
      const long = length - baseShort;
      add('drawerBottom', 'y', 'x', [], {
        x: wide(baseLess),
        y: at(base),
        z: { from: { length: long }, to: atBox(1) },
      }, 'carcass', own);
      add('drawerBack', 'z', 'x', ['+y'], {
        x: wide(backLess),
        y: { from: lower(under + thickness), to: { length: backHeight } },
        z: at(atBox(1, -long), 'minus'),
      }, 'carcass', own);
      // The metal sides: the inner face of each is `sideIn` from the cabinet wall.
      const name = legraboxName(variant, height, load, length);
      for (const hand of ['left', 'right'] as const) {
        add('drawerSide', 'x', 'z', [], {
          x: at(side(hand, sideIn - sideThickness), hand === 'left' ? 'plus' : 'minus'),
          // Its lower edge is below the base.
          y: { from: lower(under - (baseAbove - sideAbove)), to: { length: sideHeight } },
          z: { from: { length }, to: atBox(1) },
        }, 'carcass', { thickness: sideThickness, hardware: true, name });
      }
    },
  };
};

/** In the order they are offered. */
export const DRAWER_TYPES: DrawerType[] = [
  boardBox,
  ...MERIVOBOX_HEIGHTS.map(merivobox),
  ...LEGRABOX_KINDS.flatMap((kind) =>
    ([40, 70] as const).filter((load) => kind.lengths[load].length > 0).map((load) => legrabox(kind, load)),
  ),
  ...ULTRABOX_HEIGHTS.map((h) => ultrabox(h, 'soft')),
  ...ULTRABOX_HEIGHTS.map((h) => ultrabox(h, 'push')),
];

export const drawerType = (id: string): DrawerType =>
  DRAWER_TYPES.find((type) => type.id === id) ?? boardBox;

/** The kind of a drawer already in a box. */
export function typeOfDrawer(custom: CustomBoard[], drawer: string): DrawerType {
  const own = custom.filter((b) => b.drawer === drawer);
  const stored = own.find((b) => b.drawerType)?.drawerType;
  if (stored) return drawerType(stored);
  // Boxes saved before the kind was stored say it in the name of their hardware.
  const height = own.map((b) => /MERIVOBOX ([NMKE])\b/.exec(b.name ?? '')?.[1]).find(Boolean);
  return drawerType(height ? `merivobox-${height}` : 'board');
}

/** Gives every internal drawer what it needs besides, for boxes saved without it. */
export function completeInnerFronts(custom: CustomBoard[]): CustomBoard[] {
  const inner = new Set(custom.filter((b) => b.inner && b.drawer).map((b) => b.drawer!));
  return [...inner].reduce((list, drawer) => {
    let n = 0;
    // The ids are the same each time, so that a box compares equal to itself.
    const id = () => {
      let next = `${drawer}-front-${++n}`;
      while (list.some((b) => b.id === next)) next = `${drawer}-front-${++n}`;
      return next;
    };
    return typeOfDrawer(list, drawer).finishInternal?.(list, drawer, 'rail', id) ?? list;
  }, custom);
}
