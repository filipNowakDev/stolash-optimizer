// The pieces of internal drawer fronts are sold long and cut to the cabinet:
// which cut comes out of which length. Pure.
//
// Stock lengths and article numbers from the Blum catalogue, MERIVOBOX internal
// pull-outs (publications.blum.com/2024/catalogue/pl/258, 262, 270, 272), and from
// the REJS ULTRABOX leaflet.

export const FRONT_STOCK = {
  frontPiece: { article: 'ZV4.1042M', length: 1042 },
  frontPieceGroove: { article: 'ZV4.1042NN', length: 1042 },
  gallery: { article: 'ZR4.1059U', length: 1059 },
  // REJS ULTRABOX internal drawers, leaflet page 3: front 3 and rail 4, L = 1200.
  ubFront: { article: 'TH03.1181.01', length: 1200 },
  ubRail: { article: 'TH03.1186.01', length: 1200 },
} as const;
export type CutItem = keyof typeof FRONT_STOCK;

/** What the saw takes at each cut, mm. */
export const CUT_KERF = 3;

export interface Cut {
  item: CutItem;
  length: number;
  /** Which front it is. */
  label: string;
}

export interface Bar {
  cuts: Cut[];
  /** What is left of it, mm. */
  left: number;
}

export interface CutPlan {
  item: CutItem;
  bars: Bar[];
  /** Longer than the stock: nothing to cut them from. */
  tooLong: Cut[];
}

/** The longest first, each into the length it leaves the least of. */
export function planCuts(cuts: Cut[], kerf = CUT_KERF): CutPlan[] {
  return (Object.keys(FRONT_STOCK) as CutItem[]).flatMap((item) => {
    const own = cuts.filter((c) => c.item === item).sort((a, b) => b.length - a.length);
    if (own.length === 0) return [];
    const stock = FRONT_STOCK[item].length;
    const bars: Bar[] = [];
    const tooLong: Cut[] = [];
    for (const cut of own) {
      if (cut.length > stock) {
        tooLong.push(cut);
        continue;
      }
      let best: Bar | undefined;
      for (const bar of bars)
        if (bar.left >= cut.length + kerf && (!best || bar.left < best.left)) best = bar;
      if (best) {
        best.cuts.push(cut);
        best.left = Math.round((best.left - cut.length - kerf) * 10) / 10;
      } else bars.push({ cuts: [cut], left: Math.round((stock - cut.length) * 10) / 10 });
    }
    return [{ item, bars, tooLong }];
  });
}
