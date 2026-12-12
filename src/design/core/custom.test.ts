import { describe, expect, it } from 'vitest';
import { newBox, toCustom } from './box';
import { buildCabinet, CHOICES, FACTORY_CABINET, type Board, type CarcassParams } from './cabinet';
import {
  atBox,
  atFace,
  buildCustom,
  carcassBoards,
  fitShelf,
  newBoard,
  overlaps,
  removeBoard,
  type CustomBoard,
} from './custom';
import { moveBoard } from './move';
import { rectangleOutline, splitEdge, vertexAt } from './shape';
import { toParts, type Names } from './toParts';

const params = FACTORY_CABINET;

/** Where each board is, without binary noise. */
const geometry = (boards: Board[]) =>
  Object.fromEntries(
    boards.map((b) => [
      b.id,
      [...Object.values(b.position), ...Object.values(b.size)].map((v) => Math.round(v * 1e6) / 1e6),
    ]),
  );

let variants: CarcassParams[] = [{ ...FACTORY_CABINET, shelves: 2, doors: 2, backMargin: 4 }];
for (const [key, values] of Object.entries(CHOICES)) {
  variants = variants.flatMap((v) => values.map((value) => ({ ...v, [key]: value })));
}

describe('custom boxes', () => {
  it('writes every carcass out as boards in the same places', () => {
    for (const variant of variants) {
      const built = buildCustom(variant, carcassBoards(variant));
      expect(built.errors).toEqual([]);
      expect(geometry(built.boards)).toEqual(geometry(buildCabinet(variant).boards!));
    }
  });

  it('writes a split carcass out as boards in the same places', () => {
    for (const change of [
      { split: 400, shelves: 2, doors: 2 },
      { split: 400, doorMount: 'inset' as const },
      { split: 400, back: 'groove' as const },
      { split: 400, back: 'rebate' as const },
      { split: 400, back: 'overlay' as const, backMargin: 4 },
      { split: 500, legs: 100, base: 'legs' as const },
      { split: 500, legs: 100, base: 'sides' as const },
      { split: 400, joint: 'topBottomThrough' as const, topStyle: 'rails' as const },
    ]) {
      const variant = { ...FACTORY_CABINET, ...change };
      const built = buildCustom(variant, carcassBoards(variant));
      expect(built.errors).toEqual([]);
      expect(geometry(built.boards)).toEqual(geometry(buildCabinet(variant).boards!));
    }
  });

  it('keeps following the box size and thickness once converted', () => {
    for (const variant of variants) {
      const resized = { ...variant, W: 900, H: 1000, D: 400, Tf: 19 };
      const built = buildCustom(resized, carcassBoards(variant));
      expect(geometry(built.boards)).toEqual(geometry(buildCabinet(resized).boards!));
    }
  });

  it('fits a shelf between a side and a divider', () => {
    const side = newBoard('side', 'x');
    const divider: CustomBoard = newBoard('divider', 'x');
    divider.axes.x = { at: atBox(0.5, -9), grow: 'plus' };
    const shelf = newBoard('shelf', 'y');
    shelf.axes.x = { from: atFace('side', 'max'), to: atFace('divider', 'min') };

    const width = (W: number) =>
      buildCustom({ ...params, W }, [shelf, side, divider]).boards[0]!.size.x;
    expect(width(600)).toBe(273);
    expect(width(1000)).toBe(473);
  });

  it('keeps boards in place when the one they refer to is removed', () => {
    const boards = carcassBoards(params);
    const before = geometry(buildCustom(params, boards).boards);
    const after = buildCustom(params, removeBoard(params, boards, 'side-left'));
    expect(after.errors).toEqual([]);
    delete before['side-left'];
    expect(geometry(after.boards)).toEqual(before);
  });

  it('reports boards that cannot be worked out and keeps the rest', () => {
    const a = newBoard('a', 'y');
    const b = newBoard('b', 'y');
    a.axes.x = { from: atFace('b', 'min'), to: atBox(1) };
    b.axes.x = { from: atFace('a', 'min'), to: atBox(1) };
    const lost = newBoard('lost', 'x');
    lost.axes.y = { from: atFace('nothing', 'max'), to: atBox(1) };
    const flat = newBoard('flat', 'x');
    flat.axes.y = { from: atBox(1), to: atBox(0) };

    const built = buildCustom(params, [a, b, lost, flat, newBoard('good', 'x')]);
    expect(built.boards.map((x) => x.id)).toEqual(['good']);
    expect(built.errors.map((e) => `${e.board}:${e.reason}`)).toEqual([
      'a:cycle',
      'b:cycle',
      'lost:missing',
      'flat:noRoom',
    ]);
  });

  it('finds boards that take the same space', () => {
    const { boards } = buildCustom(params, [newBoard('a', 'x'), newBoard('b', 'x')]);
    expect(overlaps(boards).map(([a, b]) => [a.id, b.id])).toEqual([['a', 'b']]);
  });

  it('converts under a new id, keeping the name', () => {
    const custom = toCustom({ ...newBox('1'), name: 'Base' }, '2');
    expect([custom.id, custom.name, custom.template, custom.boards.length]).toEqual([
      '2',
      'Base',
      'custom',
      7,
    ]);
  });
});

const names: Names = {
  roles: { side: 'side', top: 'top', bottom: 'bottom', rail: 'rail', shelf: 'shelf', back: 'back', door: 'door', panel: 'panel', blind: 'blind', drawerFront: 'drawerFront', drawerSide: 'drawerSide', drawerEnd: 'drawerEnd', drawerBottom: 'drawerBottom', drawerBack: 'drawerBack', leg: 'leg', plinth: 'plinth', handle: 'handle', endPanel: 'endPanel' },
  materials: { carcass: 'carcass', front: 'front', back: 'hdf' },
};

describe('shaped boards', () => {
  const rectangle = rectangleOutline({ uMin: false, uMax: false, wMin: true, wMax: true });
  // A side is drawn in height (u) and depth (w): dropping a point leaves a triangle.
  const triangle = () => ({ ...newBoard('t', 'x'), outline: rectangle.filter((_, i) => i !== 2) });

  it('cuts a triangle from its enclosing rectangle and marks it', () => {
    const built = buildCustom(params, [triangle(), newBoard('r', 'x')]);
    expect(built.errors).toEqual([]);
    const [shaped, plain] = toParts(built.boards, names);
    expect([shaped!.name, shaped!.length, shaped!.width]).toEqual(['side (shaped A)', 720, 560]);
    expect(shaped!.shape!.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [720, 0],
      [0, 560],
    ]);
    // Only the banded edge along a side of the rectangle reaches the cut list.
    expect(Object.keys(shaped!.edges)).toEqual(['left']);
    expect(plain!.name).toBe('side');
    // Both stand at the left of the box.
    expect(overlaps(built.boards)).toHaveLength(1);
  });

  it('follows the board when it is resized', () => {
    const [board] = buildCustom({ ...params, H: 1000 }, [triangle()]).boards;
    expect(board!.size.y).toBe(1000);
  });

  it('reports an outline that crosses itself or leaves the rectangle', () => {
    const [a, b, c, d] = rectangle;
    for (const outline of [
      [a!, c!, b!, d!],
      [a!, b!],
      [a!, b!, { ...c!, u: { side: 'max' as const, offset: -10 } }],
    ]) {
      const built = buildCustom(params, [{ ...newBoard('t', 'x'), outline }]);
      expect(built.errors.map((e) => e.reason)).toEqual(['outline']);
      expect(built.boards).toHaveLength(1);
    }
  });

  it('measures a moved point from the nearer edge and adds points', () => {
    const point = vertexAt(rectangle[0]!, 900, 100, [0, 720], [0, 560]);
    expect([point.u, point.w]).toEqual([
      { side: 'max', offset: 0 },
      { side: 'min', offset: 100 },
    ]);
    expect(splitEdge(rectangle, 0, [0, 720], [0, 560])).toHaveLength(5);
  });
});

describe('moving boards', () => {
  const boards = () => [newBoard('side', 'x'), newBoard('shelf', 'y')];
  const y = (list: CustomBoard[]) => buildCustom(params, list).rects.get('shelf')!.y[0];

  it('changes the offset away from other faces', () => {
    const moved = moveBoard(params, boards(), 'shelf', 'y', 100.4, 5);
    expect(y(moved)).toBe(460);
    expect(moved[1]!.axes.y).toMatchObject({ at: { to: null, at: 0.5, offset: 100 } });
  });

  it('snaps to a face and is measured from it afterwards', () => {
    // The top of the box is 360 above; 357 comes within reach of it.
    const moved = moveBoard(params, boards(), 'shelf', 'y', 339, 5);
    expect(y(moved)).toBe(702);
    expect(moved[1]!.axes.y).toMatchObject({ at: { to: null, at: 1, offset: 0 }, grow: 'minus' });
  });

  it('does not snap in a circle', () => {
    const follower = newBoard('follower', 'y');
    follower.axes.y = { at: atFace('shelf', 'max', 100), grow: 'plus' };
    const list = [newBoard('shelf', 'y'), follower];
    const moved = moveBoard(params, list, 'shelf', 'y', 116, 5);
    expect(buildCustom(params, moved).errors).toEqual([]);
  });
});

describe('overlaps with shaped boards', () => {
  const at = (side: 'min' | 'max', offset = 0) => ({ side, offset });
  /** A side whose top slopes from full height at the rear down to `front` at the front. */
  const sloped = (front: number): CustomBoard => ({
    ...newBoard('s', 'x'),
    outline: [
      { u: at('min'), w: at('min'), band: false },
      { u: at('max'), w: at('min'), band: false },
      { u: at('min', front), w: at('max'), band: false },
      { u: at('min'), w: at('max'), band: false },
    ],
  });
  const clashing = (...boards: CustomBoard[]) => overlaps(buildCustom(params, boards).boards).length;

  it('sees a shelf running through a sloped side', () => {
    expect(clashing(sloped(300), newBoard('h', 'y'))).toBe(1);
  });

  it('stays quiet where the shelf passes over the cut away corner', () => {
    // At 100 mm from the top the side only reaches part of the depth; this shelf
    // starts in front of that.
    const shelf = newBoard('h', 'y');
    shelf.axes.y = { at: atBox(1, -100), grow: 'plus' };
    shelf.axes.z = { from: atBox(0.5), to: atBox(1) };
    expect(clashing(sloped(300), shelf)).toBe(0);
    shelf.axes.z = { from: atBox(0), to: atBox(1) };
    expect(clashing(sloped(300), shelf)).toBe(1);
  });

  it('compares boards lying the same way by their outlines', () => {
    const small = newBoard('p', 'x');
    small.axes.y = { from: { length: 50 }, to: atBox(1) };
    small.axes.z = { from: { length: 50 }, to: atBox(1) };
    expect(clashing(sloped(300), small)).toBe(0);
    small.axes.y = { from: atBox(0), to: { length: 50 } };
    expect(clashing(sloped(300), small)).toBe(1);
  });
});

describe('a new shelf', () => {
  const side = (id: string, at: number, grow: 'plus' | 'minus'): CustomBoard => {
    const board = newBoard(id, 'x');
    board.axes.x = { at: atBox(at), grow };
    return board;
  };

  it('goes between the sides, in the widest bay', () => {
    const sides = [side('l', 0, 'plus'), side('m', 0.25, 'plus'), side('r', 1, 'minus')];
    const shelf = fitShelf(params, sides, newBoard('h', 'y'));
    expect(shelf.axes.x).toEqual({ from: atFace('m', 'max'), to: atFace('r', 'min') });
    expect(overlaps(buildCustom(params, [...sides, shelf]).boards)).toEqual([]);
  });

  it('fills the box when there are no sides', () => {
    expect(fitShelf(params, [], newBoard('h', 'y')).axes.x).toEqual({
      from: atBox(0),
      to: atBox(1),
    });
  });
});

