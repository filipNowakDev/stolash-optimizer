import { describe, expect, it } from 'vitest';
import { newBox, type Box } from './box';
import { FACTORY_CABINET } from './cabinet';
import { newComposition, placedBoards, planOf, resolve, type Composition } from './composition';
import { newPanel, outfitted } from './panels';
import { plinthBoards } from './plinth';
import { buildBox } from './box';

const legged = (id: string, panels?: Box['panels']): Box => ({
  ...newBox(id, { ...FACTORY_CABINET, H: 820, legs: 100 }),
  ...(panels && { panels }),
});
const panelsOf = (box: Box) => outfitted(buildBox(box).boards!, box).filter((b) => b.role === 'endPanel');

describe('side panels', () => {
  it('cover a whole side, from the rear to the face of the door and down to the floor', () => {
    const [left, right] = panelsOf(legged('a', { left: newPanel(18), right: newPanel(18) }));
    expect(left!.position).toEqual({ x: -18, y: -100, z: 0 });
    expect(left!.size).toEqual({ x: 18, y: 820, z: 578 });
    expect(right!.position.x).toBe(600);
    expect(left!.banded).toEqual(['+z']);
  });

  it('may stop under the box, and short of the fronts', () => {
    const [panel] = panelsOf(legged('a', { left: { thickness: 18, toFloor: false, forward: 0 } }));
    expect(panel!.position.y).toBe(0);
    expect(panel!.size).toMatchObject({ y: 720, z: 560 });
  });

  const placed = (id: string, box: Box, x: number) => ({
    id,
    box,
    placement: { kind: 'free' as const, position: { x, y: 0, z: 0 } },
    links: {},
  });
  const run = (panels: Box['panels']): Composition => ({
    ...newComposition('c'),
    boxes: [placed('a', legged('a', panels), 0)],
    plinth: { sides: ['front', 'left', 'right'], setback: 50, maxLength: 2750 },
  });

  it('count towards the room a box takes in a composition', () => {
    const [a] = resolve(run({ left: newPanel(18) }));
    expect(a!.size.x).toBe(618);
    expect(a!.origin.x).toBe(18);
    expect(placedBoards([a!]).find((b) => b.id === 'a:panel-left')!.position.x).toBe(0);
    expect(Math.min(...planOf(a!).map((p) => p.x))).toBe(0);
  });

  it('take the place of the plinth on their side', () => {
    const both = run(undefined);
    const covered = run({ left: newPanel(18) });
    const count = (c: Composition) => plinthBoards(c, resolve(c)).length;
    expect(count(both)).toBe(3);
    expect(count(covered)).toBe(2);
  });
});

describe('a turned box with a panel', () => {
  it('keeps the panel inside the room the box takes', () => {
    const box = legged('a', { left: newPanel(18) });
    const [a] = resolve({
      ...newComposition('c'),
      boxes: [
        { id: 'a', box, placement: { kind: 'free', position: { x: 100, y: 0, z: 0 } }, links: {}, angle: 90 },
      ],
    });
    const plan = planOf(a!);
    expect(Math.min(...plan.map((p) => p.x))).toBeCloseTo(100);
    expect(Math.min(...plan.map((p) => p.z))).toBeCloseTo(0);
    expect(Math.max(...plan.map((p) => p.z))).toBeCloseTo(a!.size.z);
    expect(a!.size.z).toBeCloseTo(618);
  });
});
