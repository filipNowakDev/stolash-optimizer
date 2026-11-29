import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';
import { addDrawers } from './drawers';
import { drill } from './drilling';
import { tooDeep } from './tooDeep';

const open = newOpenCabinet('o');
const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
const filled = (inner: boolean, setback = open.params.innerSetback) => {
  let n = 0;
  const params = { ...open.params, innerSetback: setback };
  const boards = addDrawers(params, open.boards, field, 1, () => `n${++n}`, 'merivobox-M', inner);
  return buildCustom(params, boards).boards;
};
const frontOf = (boards: ReturnType<typeof filled>) =>
  Math.max(...boards.filter((b) => b.drawer && b.role !== 'drawerFront').map((b) => b.position.z + b.size.z));
const runners = (boards: ReturnType<typeof filled>) =>
  drill(boards, 600, 'confirmat').holes.filter((h) => h.kind === 'runner').map((h) => h.at.z);

describe('a drawer behind a door', () => {
  it('stands 10 behind the front, its runner holes with it', () => {
    expect(frontOf(filled(true))).toBe(550);
    expect(frontOf(filled(false))).toBe(560);
    expect(Math.max(...runners(filled(true)))).toBe(Math.max(...runners(filled(false))) - 10);
  });

  it('is told apart when it was designed deeper than the setback leaves room for', () => {
    let n = 0;
    const params = { ...open.params, innerSetback: 0 };
    const made = addDrawers(params, open.boards, field, 1, () => `n${++n}`, 'merivobox-M', true);
    expect(tooDeep(buildCustom(params, made).boards)).toEqual([]);
    expect(tooDeep(buildCustom({ ...params, innerSetback: 20 }, made).boards)).toHaveLength(1);
  });

  it('takes the setting, and a shorter runner when the depth runs out', () => {
    expect(frontOf(filled(true, 0))).toBe(560);
    // 560 deep, less the back: 550 fits, but not 40 further in.
    const long = (boards: ReturnType<typeof filled>) =>
      Math.max(...boards.filter((b) => b.role === 'drawerSide').map((b) => b.size.z));
    expect(long(filled(true, 60))).toBeLessThan(long(filled(true, 0)));
  });
});
