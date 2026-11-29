import { describe, expect, it } from 'vitest';
import { FACTORY_CABINET } from './cabinet';
import { atBox, atFace, buildCustom, newBoard, overlaps, type CustomBoard } from './custom';
import { moveBoard } from './move';
import { rectangleOutline } from './shape';
import { silhouette } from './solid';
import { tiltBoard, turnBoard } from './turn';

const params = FACTORY_CABINET;
const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0;

/** A 300 x 100 board standing in the front plane, away from the box walls. */
const panel = (id = 'p'): CustomBoard => ({
  ...newBoard(id, 'z'),
  banded: ['+y'],
  axes: {
    x: { from: atBox(0, 100), to: { length: 300 } },
    y: { from: atBox(0, 200), to: { length: 100 } },
    z: { at: atBox(0, 100), grow: 'plus' },
  },
});

const built = (boards: CustomBoard[], id = 'p') => {
  const board = buildCustom(params, boards).boards.find((b) => b.id === id)!;
  return {
    size: Object.values(board.size).map(round),
    position: Object.values(board.position).map(round),
    board,
  };
};

describe('a quarter turn', () => {
  it('keeps the size and turns grain and banding with the board', () => {
    const turned = turnBoard(params, [panel()], 'p', 'front');
    const { size, position, board } = built(turned);
    expect(size).toEqual([100, 300, 18]);
    expect(position).toEqual([200, 100, 100]);
    expect([board.grainAxis, board.banded]).toEqual(['x', ['+x']]);
  });

  it('changes which way the board stands', () => {
    const { size, board } = built(turnBoard(params, [panel()], 'p', 'top'));
    expect(size).toEqual([18, 100, 300]);
    expect([board.thicknessAxis, board.role]).toEqual(['x', 'side']);
  });

  it('comes back after four turns, shape and all', () => {
    const outline = rectangleOutline({ uMin: false, uMax: true, wMin: false, wMax: false });
    const start = [{ ...panel(), outline: outline.slice(0, 3) }];
    const points = (boards: CustomBoard[]) =>
      built(boards).board.points!.map((p) => [round(p.u), round(p.w), p.band]);
    for (const view of ['front', 'side', 'top'] as const) {
      let boards: CustomBoard[] = start;
      for (let i = 0; i < 4; i++) boards = turnBoard(params, boards, 'p', view);
      expect(built(boards).size).toEqual(built(start).size);
      expect(points(boards)).toEqual(points(start));
    }
  });

  it('leaves boards measured from it where they are', () => {
    const shelf = newBoard('h', 'y');
    shelf.axes.x = { from: atFace('p', 'max'), to: atBox(1) };
    const after = turnBoard(params, [panel(), shelf], 'p', 'front');
    expect(built(after, 'h').position[0]).toBe(400);
  });
});

describe('a tilted board', () => {
  it('turns about its middle, clockwise as seen', () => {
    const boards = tiltBoard(params, [panel()], 'p', { view: 'front', angle: 90 });
    const corners = silhouette(built(boards).board, 'front');
    expect(Math.min(...corners.map(([x]) => x))).toBeCloseTo(200);
    expect(Math.max(...corners.map(([, y]) => y))).toBeCloseTo(400);
    // The lower left corner goes to the upper left.
    expect(corners[0]!.map(round)).toEqual([200, 400]);
  });

  it('overlaps only where it really is', () => {
    const small = (x: number, y: number): CustomBoard => ({
      ...newBoard('s', 'z'),
      axes: {
        x: { from: atBox(0, x), to: { length: 10 } },
        y: { from: atBox(0, y), to: { length: 10 } },
        z: { at: atBox(0, 100), grow: 'plus' },
      },
    });
    const count = (other: CustomBoard, angle: number) => {
      const boards = tiltBoard(params, [panel(), other], 'p', { view: 'front', angle });
      return overlaps(buildCustom(params, boards).boards).length;
    };
    // Near the left end: covered while level, clear once the board stands at 45 degrees.
    expect(count(small(105, 245), 0)).toBe(1);
    expect(count(small(105, 245), 45)).toBe(0);
    // Up and to the left of the middle: where clockwise takes the left end.
    expect(count(small(165, 325), 45)).toBe(1);
    expect(count(small(165, 325), -45)).toBe(0);
  });

  it('is not measured from, and does not snap', () => {
    const shelf = newBoard('h', 'y');
    shelf.axes.x = { from: atFace('p', 'max'), to: atBox(1) };
    const boards = tiltBoard(params, [panel(), shelf], 'p', { view: 'front', angle: 30 });
    expect(boards[1]!.axes.x).toEqual({ from: atBox(0, 400), to: atBox(1) });
    const moved = moveBoard(params, boards, 'p', 'x', -95, 20);
    expect(moved[0]!.axes.x).toEqual({ from: atBox(0, 5), to: { length: 300 } });
    expect(tiltBoard(params, boards, 'p', undefined)[0]).toEqual(panel());
  });

  it('keeps its lean through a quarter turn', () => {
    const tilted = tiltBoard(params, [panel()], 'p', { view: 'side', angle: 20 });
    const turned = turnBoard(params, tilted, 'p', 'top');
    // What was seen from the left is now seen from behind, so the sense flips.
    expect(turned[0]!.tilt).toEqual({ view: 'front', angle: -20 });
  });
});
