// Blum MERIVOBOX, standard cabinet, from the Blum "Catalogue and technical
// manual 2024/2025", pages 254-265 (publications.blum.com). Only the numbers
// needed to cut the wooden parts and to check that a drawer fits. Pure.
//
// The base and back sizes agree with Blum assembly document MD-053/5 (06.22),
// page 4. It also lists a height F (back 248), left out until its space
// requirement and nominal lengths are known.

export type MerivoboxHeight = 'N' | 'M' | 'K' | 'E';

export const MERIVOBOX = {
  /** Chipboard thickness of the base and the back. */
  thickness: 16,
  /** Both are this much narrower than the inside width of the cabinet. */
  widthLess: 51,
  /** The base is this much shorter than the nominal length, with a chipboard back. */
  baseLess: 26,
  /** Inside cabinet depth needed beyond the nominal length. */
  depthMore: 3,
  heights: {
    N: { back: 60.5, space: 85.5, side: 68.5, lengths: [400, 450, 500, 550] },
    M: { back: 83, space: 108, side: 91, lengths: [270, 300, 350, 400, 450, 500, 550, 600] },
    K: { back: 121, space: 146, side: 129, lengths: [300, 350, 400, 450, 500, 550, 600] },
    // High fronted pull-out with gallery: M sides with a rail above.
    E: { back: 184, space: 209, side: 91, lengths: [270, 300, 350, 400, 450, 500, 550, 600] },
  },
} as const;

export const MERIVOBOX_HEIGHTS = Object.keys(MERIVOBOX.heights) as MerivoboxHeight[];

/** How the hardware of one drawer is listed. */
export const merivoboxName = (height: MerivoboxHeight, length: number) =>
  `Blum MERIVOBOX ${height}, NL ${length}`;
