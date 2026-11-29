import { describe, expect, it } from 'vitest';
import { namesFor } from '../ui/names';
import { newBox } from './box';
import { buildCabinet } from './cabinet';
import { paint, type Finish } from './finish';
import { grainLocks, toParts } from './toParts';

const boards = buildCabinet(newBox('b').params).boards!;
const finish: Finish = {
  body: { kind: 'chipboard', decor: 'White', colour: '#f2f1ec', grain: false },
  front: { kind: 'mdf', decor: 'Sage', colour: '#9caf88', grain: false, pattern: 'frame' },
};
const names = namesFor('en', '', finish);
const part = (name: string) => toParts(boards, names).find((p) => p.name.startsWith(name))!;

describe('finish', () => {
  it('names the material by board and decor, and marks milled fronts', () => {
    expect(part('Side').material).toBe('Laminated chipboard White');
    expect(part('Door').material).toBe('MDF Sage');
    expect(part('Door').name).toBe('Door (milled frame)');
    expect(part('Side').name).toBe('Side');
    expect(grainLocks(names)['Laminated chipboard White']).toBe(false);
  });

  it('leaves lacquered MDF fronts unbanded', () => {
    expect(part('Door').edges).toEqual({});
    expect(Object.keys(part('Side').edges).length).toBeGreaterThan(0);
  });

  it('mills nothing into chipboard', () => {
    const chip = { front: { ...finish.front!, kind: 'chipboard' as const } };
    expect(namesFor('en', '', chip).pattern).toBeUndefined();
    expect(paint(boards, chip).some((b) => b.pattern)).toBe(false);
  });

  it('colours the boards for the drawings, patterns on faces only', () => {
    const painted = paint(boards, finish);
    expect(painted.find((b) => b.role === 'side')!.colour).toBe('#f2f1ec');
    expect(painted.find((b) => b.role === 'back')!.colour).toBeUndefined();
    expect(painted.filter((b) => b.pattern).map((b) => b.role)).toEqual(['door']);
  });

  it('changes nothing while undecided', () => {
    expect(paint(boards, undefined)).toBe(boards);
    expect(namesFor('en', '').materials.carcass).toBe('Carcass board');
  });
});
