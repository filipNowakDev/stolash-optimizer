// REJS ULTRABOX, from the maker's leaflet "UB ulotka A5 z push open" (api.rejs.eu,
// 4 pages: ordering, fitting space, base and back, front, synchronizer). Only the
// numbers needed to cut the wooden parts, to check that a drawer fits, to drill
// the runners and to say what goes into it. Pure.
//
// H is the height of the back wall, which names the drawer. What the leaflet does
// not give is drawn as an assumption, and said so where it is used:
//  - the thickness of the base and back (16, confirmed by the workshop),
//  - the thickness of a metal side and the height of the universal metal front
//    (the drawing is simplified; the length to cut, which is what is bought, is exact),
//  - the diameter and depth of the front fixing holes.

export type UltraboxHeight = 86 | 118 | 167 | 199;

/** How the drawer opens: soft close, or push-open (outer drawers only). */
export type UltraboxMechanism = 'soft' | 'push';

export const ULTRABOX_HEIGHTS: UltraboxHeight[] = [86, 118, 167, 199];

/** Nominal lengths of the runners, as on sale. */
export const ULTRABOX_LENGTHS = [300, 350, 400, 450, 500, 550];

export const ULTRABOX = {
  /** Chipboard thickness of the base and back: not in the leaflet. */
  thickness: 16,
  /** Base width = inside width of the cabinet LW less this. */
  baseLess: 75,
  /** Back width = LW less this. */
  backLess: 87,
  /** Base length = NL less this. */
  baseShort: 24,
  /** Inside cabinet depth needed beyond NL: outer drawers NL + 3, inner NL + 3 + 9. */
  depthMore: 3,
  innerMore: 9,
  /** From the floor of the drawer's space up to the underside of its base. */
  baseAbove: 25,
  /** The metal side, drawn this thick; the base lies under its inner edge. */
  sideThickness: 12,
  /** Front pieces of an internal drawer are cut this much shorter than LW. */
  frontLess: 98,
  railLess: 85,
  /** The universal metal front is drawn this high (it has to fit H = 86); the rail 12. */
  frontHeight: 80,
  railHeight: 12,
  /** Stock lengths of the front and rail, and of the synchronizer beam, mm. */
  stock: 1200,
  /** The synchronizer beam is cut to LW less this. */
  beamLess: 128,
  /**
   * Fitting space (E, min.) from the floor of the drawer's space to what is over
   * it; by height, without and with the synchronizer. Soft close and push-open
   * without one share the first.
   */
  space: {
    86: { plain: 115, sync: 132 },
    118: { plain: 150, sync: 167 },
    167: { plain: 198, sync: 215 },
    199: { plain: 230, sync: 247 },
  },
  /**
   * Runner screws, 5 x 12: heights F and G above the floor of the space, without
   * and with the synchronizer (push-open only); from the front of the cabinet
   * side the first at 37 (inner drawers 46) and the second 224 behind it up to
   * NL 400, 256 from NL 450. The leaflet gives each bracket's reference, not
   * every screw in it.
   */
  runner: {
    d: 5,
    depth: 12,
    rows: { plain: [33, 49], sync: [50, 66] },
    first: 37,
    firstInner: 46,
    apart: { short: 224, long: 256 },
    longFrom: 450,
  },
  /**
   * Heights of the front fixing holes from the lower edge of the front: J, then
   * 32, then K and L as the height has them (J is 47.5 or, with the synchronizer,
   * 64.5). Across the front: 15.5 from the inside face of the cabinet side
   * (leaflet drawings, confirmed by the workshop). Their diameter and depth are
   * not in the leaflet: 5 x 12 is assumed.
   */
  front: {
    d: 5,
    depth: 12,
    fromSide: 15.5,
    first: { plain: 47.5, sync: 64.5 },
    steps: { 86: [32], 118: [32, 32], 167: [32, 64, 32], 199: [32, 64, 32] },
  },
} as const;

/** Whether the width calls for the synchronizer: wider than the runner is long. */
export const needsSync = (opening: number, length: number) => opening > length;

/** Ordering indices, leaflet page 3; the length steps by one index every 50. */
const FIRST_INDEX = {
  soft: { 86: 1157, 118: 1163, 167: 1169, 199: 1175 },
  push: { 86: 1208, 118: 1214, 167: 1220, 199: 1226 },
} as const;

/** The set of runners, sides and back fixings, "TH03.1157.01". */
export function ultraboxIndex(height: UltraboxHeight, length: number, mechanism: UltraboxMechanism) {
  const step = Math.round((length - ULTRABOX_LENGTHS[0]!) / 50);
  return `TH03.${FIRST_INDEX[mechanism][height] + step}.01`;
}

/** The front fixing set of an internal drawer. */
export const ULTRABOX_FRONT_FIXING: Record<UltraboxHeight, string> = {
  86: 'TH03.1182.01',
  118: 'TH03.1183.01',
  167: 'TH03.1184.01',
  199: 'TH03.1185.01',
};

export const ULTRABOX_FRONT_ARTICLE = 'TH03.1181.01';
export const ULTRABOX_RAIL_ARTICLE = 'TH03.1186.01';
export const ULTRABOX_SYNC_SET = 'TH03.1235.00.000';

/** Only the tall ones have a front rail over the metal front. */
export const hasRail = (height: UltraboxHeight) => height >= 167;

/** How the hardware of one drawer is listed; the parts of the name are read back. */
export function ultraboxName(
  height: UltraboxHeight,
  length: number,
  mechanism: UltraboxMechanism,
  sync: boolean,
) {
  const kind = mechanism === 'push' ? ` push-open${sync ? ' + sync' : ''}` : '';
  return `REJS ULTRABOX H=${height}${kind}, NL ${length}, ${ultraboxIndex(height, length, mechanism)}`;
}

export interface UltraboxName {
  height: UltraboxHeight;
  length: number;
  mechanism: UltraboxMechanism;
  sync: boolean;
  index: string;
}

/** What `ultraboxName` said, or undefined for the hardware of anything else. */
export function readUltraboxName(name: string | undefined): UltraboxName | undefined {
  const found = /ULTRABOX H=(\d+)( push-open)?( \+ sync)?, NL (\d+), (TH03\.\d+\.01)/.exec(name ?? '');
  if (!found) return undefined;
  return {
    height: Number(found[1]) as UltraboxHeight,
    mechanism: found[2] ? 'push' : 'soft',
    sync: !!found[3],
    length: Number(found[4]),
    index: found[5]!,
  };
}
