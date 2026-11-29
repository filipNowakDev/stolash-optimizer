// Words the core needs to name parts and hardware, in the interface language.
import { milledArea, millingOf, unbanded, type Finish, type Pattern, type Surface } from '../core/finish';
import { t, type Locale, type MessageId } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { Board } from '../core/cabinet';
import { doorsOverInner } from '../core/openings';
import type { Names } from '../core/toParts';

export const namesFor = (
  locale: Locale,
  boxName: string,
  finish?: Finish,
  /** The materials single fronts have of their own. */
  surfaces: Surface[] = [],
): Names => {
  const name = (id: MessageId) => t(locale, id);
  /** A chosen board is named by what is ordered; an open choice by its use. */
  const board = (surface: Surface | undefined, use: string) =>
    surface ? `${name(`finish.kind.${surface.kind}`)} ${surface.decor.trim()}`.trim() : use;
  /** What is milled, where and how wide, as the workshop needs it. */
  const milling = (board: Board) => {
    const milled = millingOf(board, finish);
    if (!milled) return undefined;
    const area = milledArea(board, milled);
    const size = milled.side === 'top' || milled.side === 'bottom' ? area.y1 - area.y0 : area.x1 - area.x0;
    return [
      ...(milled.applied ? [name('finish.mark.applied')] : []),
      name(`finish.mark.${milled.pattern as Exclude<Pattern, 'smooth'>}`),
      ...(milled.side === 'all'
        ? []
        : [`${name(`finish.side.${milled.side}`)} ${formatNumber(locale, size, 0)} mm`]),
      ...(milled.pattern === 'frame' ? [] : [t(locale, 'finish.every', { pitch: milled.pitch })]),
    ].join(', ');
  };
  /** The glued-on panel covers the milled part of the front exactly. */
  const panel = (board: Board) => {
    const milled = millingOf(board, finish);
    if (!milled?.applied) return undefined;
    const area = milledArea(board, milled);
    const [x, y] = [area.x1 - area.x0, area.y1 - area.y0];
    // Its grain runs as the front's does.
    const [length, width] = board.grainAxis === 'y' ? [y, x] : [x, y];
    return {
      name: `${(boxName.trim() && `${boxName.trim()} – `) || ''}${t(locale, 'finish.panelPart', { front: board.name?.trim() || name(`design.role.${board.role}`), mill: name(`finish.mark.${milled.pattern as Exclude<Pattern, 'smooth'>}`), pitch: milled.pitch })}`,
      material: `${name('finish.panelMaterial')} ${finish?.front?.decor.trim() ?? ''}`.trim(),
      thickness: milled.panel!,
      length: Math.round(length * 10) / 10,
      width: Math.round(width * 10) / 10,
      quantity: 1,
      edges: {},
    };
  };
  const bare = (['carcass', 'front'] as const).filter((slot) => {
    const surface = slot === 'carcass' ? finish?.body : finish?.front;
    return surface && unbanded(surface.kind);
  });
  const drawer = finish?.drawer;
  const override = (part: Board) => {
    const other =
      part.surface ?? (drawer && part.drawer && part.material === 'carcass' ? drawer : undefined);
    return other && { material: board(other, ''), bare: unbanded(other.kind) };
  };
  return {
    override,
    milling,
    panel,
    // Lacquered or solid boards take no banding.
    ...(bare.length > 0 && { unbanded: bare }),
    grain: {
      ...(finish?.body && { carcass: finish.body.grain }),
      ...(finish?.front && { front: finish.front.grain }),
    },
    panelGrain: {
      ...(finish?.front && {
        [`${name('finish.panelMaterial')} ${finish.front.decor.trim()}`.trim()]: finish.front.grain,
      }),
      ...(drawer && { [board(drawer, '')]: drawer.grain }),
      ...Object.fromEntries(surfaces.map((s) => [board(s, ''), s.grain])),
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
      handle: name('design.role.handle'),
      plinth: name('design.role.plinth'),
      endPanel: name('design.role.endPanel'),
    },
    materials: {
      carcass: board(finish?.body, name('design.material.carcass')),
      front: board(finish?.front, name('design.material.front')),
      back: name('design.material.back'),
    },
  };
};

/** What kind of thing is bought, in the order the kinds are listed. */
export const HARDWARE_GROUPS = ['drawers', 'hinges', 'handles', 'legs', 'fixings'] as const;
export type HardwareGroup = (typeof HARDWARE_GROUPS)[number];

/** The pieces counted off the boards themselves: drawers, legs, handles and TIP-ONs. */
export function hardwareItems(locale: Locale, boards: Board[]) {
  // One entry per drawer and piece: its two metal sides are one set.
  const lines = new Set(
    boards
      // Handles are counted from the fronts they are on.
      .filter((board) => board.hardware && board.role !== 'handle')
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
  const legs = new Set(
    boards
      .filter((board) => board.role === 'leg')
      .map((board) => t(locale, 'hw.leg', { h: formatNumber(locale, board.size.y, 1) })),
  );
  const bought = new Map<string, number>();
  for (const line of lines) {
    const item = line.slice(line.indexOf('\n') + 1);
    bought.set(item, (bought.get(item) ?? 0) + 1);
  }
  /** Handles and TIP-ONs, one to a front. */
  const openers = new Map<string, number>();
  for (const front of boards) {
    const handle = front.handle;
    if (!handle || handle.type === 'grip') continue;
    // A bought drawer takes a TIP-ON of its own system.
    const bought = boards.some((b) => b.drawer === front.drawer && b.hardware && /MERIVOBOX/.test(b.name ?? ''));
    const line =
      handle.type === 'tipon'
        ? t(locale, front.role === 'door' ? 'hw.tipon.door' : front.drawer && bought ? 'hw.tipon.merivobox' : 'hw.tipon.drawer')
        : `${handle.type === 'bar' ? t(locale, 'hw.handle.bar', { mm: handle.spacing }) : t(locale, 'hw.handle.knob')}${handle.name.trim() && `, ${handle.name.trim()}`}`;
    openers.set(line, (openers.get(line) ?? 0) + 1);
  }
  return [
    ...[...bought].map(([name, quantity]) => ({
      name,
      quantity,
      group: (legs.has(name) ? 'legs' : 'drawers') as HardwareGroup,
    })),
    ...[...openers].map(([name, quantity]) => ({ name, quantity, group: 'handles' as HardwareGroup })),
  ];
}

/** The same as counted lines, with notes of the hinges that are not the ordinary ones. */
export function hardwareLines(locale: Locale, boards: Board[]): string[] {
  const hinged = doorsOverInner(boards).length;
  const cornered = boards.filter((b) => b.onFixed).length;
  return [
    ...(cornered > 0 ? [t(locale, 'design.cornerHinges', { n: cornered })] : []),
    ...hardwareItems(locale, boards).map(({ name, quantity }) => `${quantity} × ${name}`),
    ...(hinged > 0 ? [t(locale, 'design.zeroHinges', { n: hinged })] : []),
  ];
}
