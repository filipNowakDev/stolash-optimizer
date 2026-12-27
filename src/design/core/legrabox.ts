// Blum LEGRABOX, standard cabinet, from the Blum "Catalogue and technical
// manual 2024/2025" (publications.blum.com/2024/catalogue/en/N/, N the printed
// page): planning pages 201-223, order pages 200-222, cabinet profile fixing
// positions 248; side heights from blum.com. Only what is needed to cut the
// wooden parts, to check that a drawer fits and to drill. Pure.
//
// Read from the drawings, not stated in words: the size of the space above the
// runner screw, the front and runner holes. Check them against the catalogue
// before drilling for real. Not worked out: the holes for the chipboard back
// fixings and the base, which the catalogue gives but need the lateral position
// of the bracket (page 201 and following, "Installation dimensions - back").

export type LegraboxHeight = 'N' | 'M' | 'K' | 'C' | 'F';
/** Standard is N, M and K; pure and free are the high ones, C and F. */
export type LegraboxVariant = 'standard' | 'pure' | 'free';
/** Dynamic carrying capacity, kg. */
export type LegraboxLoad = 40 | 70;

/** Per height; the lengths are per kind, below. */
interface HeightData {
  /** Drawer side height, mm. */
  side: number;
  /** The chipboard back, mm high (page 201 and following, "Cutting"). */
  back: number;
  /** Space above the runner screw, mm; inner is for a drawer behind a door. */
  above: number;
  inner: number | null;
  /** From the floor of the space to the underside of the base; page "Installation front". */
  baseAbove: number;
  /** Front fixing (EXPANDO) holes, mm above the floor of the space, in the first pattern. */
  front: readonly number[];
  /** Chipboard back fixing holes, mm above the top of the base (not drilled yet). */
  backFix: readonly number[];
}

export const LEGRABOX = {
  /** Chipboard thickness of the base and the back. */
  thickness: 16,
  /** The base is this much narrower than the inside width of the cabinet. */
  baseLess: 35,
  /** The back is this much narrower. */
  backLess: 38,
  /** The base is this much shorter than the nominal length, with a chipboard back. */
  baseShort: 10,
  /** Inside cabinet depth needed beyond the nominal length. */
  depthMore: 3,
  /** Drawer side thickness. */
  sideThickness: 12.8,
  /** From the cabinet wall to the inner face of the side; the outer is 12.8 less. */
  sideIn: 20.5,
  /** From the floor of the space up to the lower edge of the side: drawn outline only. */
  sideAbove: 13,
  /** The runner screw: this high above the floor of the space (+1 if fitted before the cabinet is built). */
  screw: 38,
  /** Holes. Ø10 for the EXPANDO front fixing; its depth is not in the catalogue. */
  drill: {
    runner: { d: 5, depth: 12 },
    front: { d: 10, depth: 10, fromWall: 14 },
  },
  heights: {
    N: { side: 66.5, back: 39, above: 42, inner: null, baseAbove: 23.4, front: [45.5, 61.5], backFix: [19] },
    M: { side: 90.5, back: 63, above: 68, inner: 66, baseAbove: 23.4, front: [51, 83], backFix: [19, 51] },
    K: { side: 128.5, back: 101, above: 106, inner: 104, baseAbove: 23.4, front: [51, 83], backFix: [19, 51, 83] },
    C: { side: 177, back: 148, above: 155, inner: 153, baseAbove: 24.4, front: [51, 83, 179], backFix: [19, 51, 115, 131] },
    F: { side: 241, back: 212, above: 219, inner: null, baseAbove: 24.4, front: [51, 83, 179, 211, 243], backFix: [19, 51, 147, 179, 211] },
  } satisfies Record<LegraboxHeight, HeightData>,
} as const;

export interface LegraboxKind {
  variant: LegraboxVariant;
  height: LegraboxHeight;
  /** Nominal lengths on sale, per load class; an empty one is not made. */
  lengths: Record<LegraboxLoad, number[]>;
}

const range = (from: number, to: number, ...skip: number[]) =>
  [270, 300, 350, 400, 450, 500, 550, 600, 650].filter((l) => l >= from && l <= to && !skip.includes(l));

/** In the order they are offered; lengths from the order pages 200-222. */
export const LEGRABOX_KINDS: LegraboxKind[] = [
  { variant: 'standard', height: 'N', lengths: { 40: range(400, 550), 70: [] } },
  { variant: 'standard', height: 'M', lengths: { 40: range(270, 600), 70: range(450, 650) } },
  { variant: 'standard', height: 'K', lengths: { 40: range(300, 600), 70: range(450, 600) } },
  { variant: 'pure', height: 'C', lengths: { 40: range(270, 600), 70: range(450, 650) } },
  { variant: 'pure', height: 'F', lengths: { 40: range(400, 600), 70: range(450, 650) } },
  { variant: 'free', height: 'C', lengths: { 40: range(350, 600), 70: range(450, 650) } },
];

const LABEL: Record<LegraboxVariant, string> = { standard: '', pure: 'pure ', free: 'free ' };

/** How the hardware of one drawer is listed. */
export const legraboxName = (
  variant: LegraboxVariant,
  height: LegraboxHeight,
  load: LegraboxLoad,
  length: number,
) => `Blum LEGRABOX ${LABEL[variant]}${height} ${load} kg, NL ${length}`;

/** What `legraboxName` said, or undefined for the hardware of anything else. */
export function readLegraboxName(name: string | undefined) {
  const found = /LEGRABOX (?:(pure|free) )?([NMKCF]) (40|70) kg, NL (\d+)/.exec(name ?? '');
  if (!found) return undefined;
  return {
    variant: (found[1] ?? 'standard') as LegraboxVariant,
    height: found[2] as LegraboxHeight,
    load: Number(found[3]) as LegraboxLoad,
    length: Number(found[4]),
  };
}

/**
 * Runner screws of the cabinet profile, mm from the front of the cabinet side
 * (catalogue page 248: 750 for 40 kg, 753 for 70 kg). The optional extra screw
 * for greater stability is left out.
 */
export function legraboxRunner(load: LegraboxLoad, length: number): number[] {
  if (load === 40) {
    if (length <= 270) return [19, 37, 69, 197];
    if (length <= 350) return [19, 37, 69, 229, 261];
    if (length <= 500) return [19, 37, 69, 243, 261, 293];
    return [19, 37, 69, 243, 261, 293, 357];
  }
  const base = [19, 28, 37, 69, 243, 261, 293];
  if (length <= 450) return base;
  if (length <= 600) return [...base, 357];
  return [...base, 357, 453];
}
