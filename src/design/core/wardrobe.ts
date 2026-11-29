// A two-door wardrobe to start from (docs/PRD-designer.md section 8). Pure.
//
// An ordinary custom box: every board can be moved, reshaped or removed, and the
// whole follows the box size because the boards refer to it and to each other.
import type { CustomBox } from './box';
import {
  FACTORY_CABINET,
  type Axis,
  type BoardRole,
  type CarcassParams,
  type Face,
  type MaterialSlot,
} from './cabinet';
import { atBox, atFace, type CustomBoard, type End, type Placing, type Ref } from './custom';

export interface WardrobeNames {
  divider: string;
  plinth: string;
}

const PLINTH = 80;
/** From the top of the box to the underside of the shelf over the hanging space. */
const HAT_SHELF = 350;

export function newWardrobe(
  id: string,
  names: WardrobeNames,
  start: Readonly<CarcassParams> = FACTORY_CABINET,
): CustomBox {
  const { T, Tf, Tb, Td, reveal, doorGap, shelfClearance, shelfSetback, innerSetback, base, plinthSetback } = start;
  const boards: CustomBoard[] = [];
  const add = (
    boardId: string,
    role: BoardRole,
    thicknessAxis: Axis,
    grainAxis: Axis,
    banded: Face[],
    axes: Record<Axis, Placing>,
    material: MaterialSlot = 'carcass',
    name?: string,
  ) =>
    boards.push({
      id: boardId,
      role,
      ...(name && { name }),
      material,
      thicknessAxis,
      grainAxis,
      banded,
      axes,
    });
  const span = (from: End, to: End): Placing => ({ from, to });
  const at = (ref: Ref, grow: 'plus' | 'minus' = 'plus'): Placing => ({ at: ref, grow });

  const behind = atFace('back', 'max');
  const depth = span(behind, atBox(1));
  const shelfDepth = span(behind, atBox(1, -shelfSetback));
  const upright = span(atBox(0), atBox(1));
  add('side-left', 'side', 'x', 'y', ['+z'], { x: at(atBox(0)), y: upright, z: depth });
  add('side-right', 'side', 'x', 'y', ['+z'], { x: at(atBox(1), 'minus'), y: upright, z: depth });

  const inside = span(atFace('side-left', 'max'), atFace('side-right', 'min'));
  add('bottom', 'bottom', 'y', 'x', ['+z'], { x: inside, y: at(atBox(0, PLINTH)), z: depth });
  add('top', 'top', 'y', 'x', ['+z'], { x: inside, y: at(atBox(1), 'minus'), z: depth });
  add(
    'plinth',
    'panel',
    'z',
    'x',
    [],
    {
      x: inside,
      y: span(atBox(0), atFace('bottom', 'min')),
      z: at(atBox(1, -plinthSetback), 'minus'),
    },
    'carcass',
    names.plinth,
  );
  add(
    'divider',
    'side',
    'x',
    'y',
    ['+z'],
    {
      x: at(atBox(0.5, -T / 2)),
      y: span(atFace('bottom', 'max'), atFace('top', 'min')),
      z: depth,
    },
    'carcass',
    names.divider,
  );

  // Left: hanging space under one shelf. Right: shelves.
  add('shelf-hat', 'shelf', 'y', 'x', ['+z'], {
    x: span(atFace('side-left', 'max'), atFace('divider', 'min')),
    y: at(atBox(1, -HAT_SHELF)),
    // Fixed, so to the front edges.
    z: depth,
  });
  [0.25, 0.45, 0.65, 0.82].forEach((height, i) =>
    add(`shelf-${i + 1}`, 'shelf', 'y', 'x', ['+z'], {
      x: span(atFace('divider', 'max', shelfClearance), atFace('side-right', 'min', -shelfClearance)),
      y: at(atBox(height)),
      z: shelfDepth,
    }),
  );
  for (const board of boards) if (/^shelf-\d/.test(board.id)) board.removable = true;

  add(
    'back',
    'back',
    'z',
    'y',
    [],
    { x: span(atBox(0), atBox(1)), y: upright, z: at(atBox(0)) },
    'back',
  );

  const doors: [End, End][] = [
    [atBox(0, reveal), atBox(0.5, -doorGap / 2)],
    [atBox(0.5, doorGap / 2), atBox(1, -reveal)],
  ];
  doors.forEach(([from, to], i) =>
    add(
      `door-${i + 1}`,
      'door',
      'z',
      'y',
      ['-x', '+x', '-y', '+y'],
      {
        x: span(from, to),
        y: span(atFace('bottom', 'min'), atBox(1, -reveal)),
        z: at(atBox(1)),
      },
      'front',
    ),
  );

  return {
    schemaVersion: 1,
    id,
    name: '',
    template: 'custom',
    params: {
      W: 1200,
      H: 2200,
      D: 600,
      T,
      Tf,
      Tb,
      reveal,
      doorGap,
      shelfClearance,
      shelfSetback,
      innerSetback,
      legs: 0,
      base,
      plinthSetback,
      Td,
    },
    boards,
  };
}
