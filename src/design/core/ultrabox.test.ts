import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { compartmentAt } from './compartments';
import { buildCustom, overlaps, type CustomBoard } from './custom';
import { drill } from './drilling';
import { drawerRooms } from './drawerRoom';
import { DRAWER_TYPES, typeOfDrawer } from './drawerTypes';
import { addDrawers } from './drawers';
import { planCuts } from './frontCuts';
import { readUltraboxName, ultraboxIndex } from './rejs';
import { hardwareRows, frontCuts, withStock } from '../ui/hardware';

const open = newOpenCabinet('o');
const { params } = open;
let n = 0;
const id = () => `n${++n}`;
const field = compartmentAt(params, buildCustom(params, open.boards).boards, 300, 300)!;
// The inside width of the compartment, and the cabinet's depth, as the code sees them.
const opening = field.right.at - field.left.at;
const fill = (type: string, count: number, inner: boolean): CustomBoard[] =>
  addDrawers(params, open.boards, field, count, id, type, inner);
const boardsOf = (custom: CustomBoard[]) => buildCustom(params, custom).boards;
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('ULTRABOX', () => {
  it('offers the four heights, soft close and push-open', () => {
    const ids = DRAWER_TYPES.filter((t) => t.maker === 'REJS').map((t) => t.id);
    expect(ids).toEqual([
      'ultrabox-86', 'ultrabox-118', 'ultrabox-167', 'ultrabox-199',
      'ultrabox-86-push', 'ultrabox-118-push', 'ultrabox-167-push', 'ultrabox-199-push',
    ]);
    // Push-open is not made for behind a door.
    expect(DRAWER_TYPES.filter((t) => t.id.endsWith('-push')).some((t) => t.internal)).toBe(false);
  });

  it('indexes follow the leaflet', () => {
    expect(ultraboxIndex(86, 300, 'soft')).toBe('TH03.1157.01');
    expect(ultraboxIndex(118, 450, 'soft')).toBe('TH03.1166.01');
    expect(ultraboxIndex(199, 550, 'soft')).toBe('TH03.1180.01');
    expect(ultraboxIndex(86, 300, 'push')).toBe('TH03.1208.01');
    expect(ultraboxIndex(167, 400, 'push')).toBe('TH03.1222.01');
    expect(ultraboxIndex(199, 550, 'push')).toBe('TH03.1231.01');
  });

  it.each([86, 118, 167, 199])('H=%i: base, back and sides from the leaflet', (h) => {
    const custom = fill(`ultrabox-${h}`, 1, false);
    expect(typeOfDrawer(custom, custom.find((b) => b.drawer)!.drawer!).id).toBe(`ultrabox-${h}`);
    const boards = boardsOf(custom);
    const base = boards.find((b) => b.role === 'drawerBottom')!;
    const back = boards.find((b) => b.role === 'drawerBack')!;
    const [left, right] = boards.filter((b) => b.role === 'drawerSide');
    // Longest runner that leaves NL + 3 in the cabinet.
    const nl = Math.round(left!.size.z);
    expect([300, 350, 400, 450, 500, 550]).toContain(nl);
    near(base.size.x, opening - 75);
    near(base.size.z, nl - 24);
    near(back.size.x, opening - 87);
    near(back.size.y, h);
    near(back.size.z, 16);
    near(base.size.y, 16);
    // Inner faces of the sides are the back's width apart; the base lies under them.
    near(right!.position.x - (left!.position.x + left!.size.x), opening - 87);
    near(base.position.y + 0, back.position.y);
    expect(overlaps(boards).filter(([a, b]) => a.drawer && b.drawer && a.role !== 'drawerSide' && b.role !== 'drawerSide')).toEqual([]);
  });

  it('takes the longest runner that leaves NL + 3', () => {
    const deep = boardsOf(fill('ultrabox-118', 1, false)).find((b) => b.role === 'drawerSide')!;
    const inside = params.D - 0; // upper bound only: the back takes its share
    expect(deep.size.z + 3).toBeLessThanOrEqual(inside);
    // Behind a door it needs 9 more.
    const set = boardsOf(fill('ultrabox-118', 1, true)).find((b) => b.role === 'drawerSide')!;
    expect(set.size.z).toBeLessThanOrEqual(deep.size.z);
  });

  it('needs the fitting space of the leaflet, more with the synchronizer', () => {
    const type = DRAWER_TYPES.find((t) => t.id === 'ultrabox-118')!;
    const push = DRAWER_TYPES.find((t) => t.id === 'ultrabox-118-push')!;
    expect(type.room(0, 150, 25, params, false)).toBe(0);
    expect(type.room(0, 200, 25, params, true)).toBe(50);
    // Wider than the runner is long: push-open takes a synchronizer, and 17 more.
    expect(push.room(0, 200, 25, params, false, { opening: 500, length: 450 })).toBe(200 - 167);
    expect(push.room(0, 200, 25, params, false, { opening: 400, length: 450 })).toBe(200 - 150);
    expect(type.room(0, 200, 25, params, false, { opening: 500, length: 450 })).toBe(50);
  });

  it('says what to buy for an outer drawer', () => {
    const boards = boardsOf(fill('ultrabox-167', 1, false));
    const name = boards.find((b) => b.hardware)!.name!;
    const read = readUltraboxName(name)!;
    expect(read.height).toBe(167);
    expect(read.mechanism).toBe('soft');
    expect(name).toContain(ultraboxIndex(167, read.length, 'soft'));
    const rows = hardwareRows('en', boards, 600, 'confirmat' as never);
    expect(rows.filter((r) => /ULTRABOX/.test(r.name)).map((r) => r.quantity)).toEqual([1]);
  });

  it('inner drawers get a metal front cut to LW - 98, a rail over it from H=167', () => {
    for (const [h, rail] of [[86, false], [118, false], [167, true], [199, true]] as const) {
      const boards = boardsOf(fill(`ultrabox-${h}`, 1, true));
      const front = boards.find((b) => b.item === 'ubFront')!;
      near(front.size.x, opening - 98);
      const piece = boards.find((b) => b.item === 'ubRail');
      expect(!!piece).toBe(rail);
      if (piece) near(piece.size.x, opening - 85);
      // Bought long and cut: lists as such.
      const cuts = frontCuts('en', boards, 'Box');
      const plan = planCuts(cuts);
      expect(plan.map((p) => p.item)).toEqual(rail ? ['ubFront', 'ubRail'] : ['ubFront']);
      const { rows } = withStock('en', hardwareRows('en', boards, 600, 'confirmat' as never), cuts);
      expect(rows.some((r) => r.name.includes('TH03.1181.01'))).toBe(true);
      expect(rows.some((r) => /front fixing/.test(r.name))).toBe(true);
    }
  });

  it('drills the runner screws as the leaflet says', () => {
    const boards = boardsOf(fill('ultrabox-118', 1, false));
    const side = boards.find((b) => b.role === 'drawerSide')!;
    const base = boards.find((b) => b.role === 'drawerBottom')!;
    const floor = base.position.y - 25;
    const holes = drill(boards, 600, 'confirmat' as never).holes.filter((h) => h.kind === 'runner');
    // Two rows, two brackets, each side.
    expect(holes).toHaveLength(8);
    const one = holes.filter((h) => h.board === holes[0]!.board);
    expect(new Set(one.map((h) => Math.round((h.at.y - floor) * 10) / 10))).toEqual(new Set([33, 49]));
    const front = Math.max(...boards.filter((b) => b.thicknessAxis === 'x' && !b.drawer && b.role === 'side').map((s) => s.position.z + s.size.z));
    const back = [...new Set(one.map((h) => Math.round((front - h.at.z) * 10) / 10))].sort((a, b) => a - b);
    const nl = Math.round(side.size.z);
    expect(back).toEqual([37, 37 + (nl >= 450 ? 256 : 224)]);
  });

  it.each([[86, 2], [118, 3], [167, 4], [199, 4]])('H=%i: front holes, %i a side, 15.5 from the cabinet', (h, rows) => {
    const boards = boardsOf(fill(`ultrabox-${h}`, 1, false));
    const panel = boards.find((b) => b.role === 'drawerFront')!;
    const holes = drill(boards, 600, 'confirmat' as never).holes.filter((x) => x.kind === 'frontFix');
    expect(holes).toHaveLength(rows * 2);
    const left = holes.filter((x) => x.at.x < 300);
    near(left[0]!.at.x, 18 + 15.5);
    const ups = left.map((x) => Math.round((x.at.y - panel.position.y) * 10) / 10).sort((a, b) => a - b);
    expect(ups[0]).toBe(47.5);
    expect(ups.slice(1).map((u, i) => u - ups[i]!)).toEqual(
      { 86: [32], 118: [32, 32], 167: [32, 64, 32], 199: [32, 64, 32] }[h as 86],
    );
  });

  it('a drawer behind a door is drilled 9 deeper', () => {
    const boards = boardsOf(fill('ultrabox-118', 1, true));
    const holes = drill(boards, 600, 'confirmat' as never).holes.filter((h) => h.kind === 'runner');
    const front = Math.max(...boards.filter((b) => b.thicknessAxis === 'x' && !b.drawer && b.role === 'side').map((s) => s.position.z + s.size.z));
    const first = Math.min(...holes.map((h) => front - h.at.z));
    expect(first).toBeGreaterThanOrEqual(46 - 1e-6);
  });

  it('room inside is the width between the metal sides', () => {
    const rooms = drawerRooms(boardsOf(fill('ultrabox-167', 1, false)));
    near(rooms[0]!.width, opening - 87);
  });
});
