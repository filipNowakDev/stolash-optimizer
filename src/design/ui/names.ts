// Words the core needs to name parts and hardware, in the interface language.
import { patternOf, type Finish, type Surface } from '../core/finish';
import { t, type Locale, type MessageId } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { Board } from '../core/cabinet';
import { doorsOverInner } from '../core/openings';
import type { Names } from '../core/toParts';

export const namesFor = (locale: Locale, boxName: string, finish?: Finish): Names => {
  const name = (id: MessageId) => t(locale, id);
  /** A chosen board is named by what is ordered; an open choice by its use. */
  const board = (surface: Surface | undefined, use: string) =>
    surface ? `${name(`finish.kind.${surface.kind}`)} ${surface.decor.trim()}`.trim() : use;
  const pattern = patternOf(finish?.front);
  return {
    ...(pattern !== 'smooth' && { pattern: name(`finish.mark.${pattern}`) }),
    // Lacquered MDF fronts are finished all round, without banding.
    ...(finish?.front?.kind === 'mdf' && { unbanded: ['front' as const] }),
    grain: {
      ...(finish?.body && { carcass: finish.body.grain }),
      ...(finish?.front && { front: finish.front.grain }),
    },
    prefix: boxName.trim() && `${boxName.trim()} – `,
    shaped: name('shape.mark'),
    roles: {
      side: name('design.role.side'),
      top: name('design.role.top'),
      bottom: name('design.role.bottom'),
      rail: name('design.role.rail'),
      shelf: name('design.role.shelf'),
      back: name('design.role.back'),
      door: name('design.role.door'),
      panel: name('design.role.panel'),
      blind: name('design.role.blind'),
      drawerFront: name('design.role.drawerFront'),
      drawerSide: name('design.role.drawerSide'),
      drawerEnd: name('design.role.drawerEnd'),
      drawerBottom: name('design.role.drawerBottom'),
      drawerBack: name('design.role.drawerBack'),
      leg: name('design.role.leg'),
      plinth: name('design.role.plinth'),
    },
    materials: {
      carcass: board(finish?.body, name('design.material.carcass')),
      front: board(finish?.front, name('design.material.front')),
      back: name('design.material.back'),
    },
  };
};

/** What has to be bought for these boards, as counted lines. */
export function hardwareLines(locale: Locale, boards: Board[]): string[] {
  // One entry per drawer and piece: its two metal sides are one set.
  const lines = new Set(
    boards
      .filter((board) => board.hardware)
      .map((board) => {
        const text = board.role === 'leg'
          ? t(locale, 'hw.leg', { h: formatNumber(locale, board.size.y, 1) })
          : board.item
          ? t(locale, `hw.${board.item}`, {
              x: formatNumber(locale, board.size.x, 1),
              y: formatNumber(locale, board.size.y, 1),
              // The length of a drawer's side, without grouping: part of an order number.
              z: String(Math.round(board.size.z)),
            })
          : board.inner
            ? `${board.name}, ${t(locale, 'design.innerDrawer')}`
            : board.name!;
        return `${board.drawer ?? board.id}\n${text}`;
      }),
  );
  const bought = new Map<string, number>();
  for (const line of lines) {
    const item = line.slice(line.indexOf('\n') + 1);
    bought.set(item, (bought.get(item) ?? 0) + 1);
  }
  const hinged = doorsOverInner(boards).length;
  const cornered = boards.filter((b) => b.onFixed).length;
  return [
    ...(cornered > 0 ? [t(locale, 'design.cornerHinges', { n: cornered })] : []),
    ...[...bought].map(([item, n]) => `${n} × ${item}`),
    ...(hinged > 0 ? [t(locale, 'design.zeroHinges', { n: hinged })] : []),
  ];
}
