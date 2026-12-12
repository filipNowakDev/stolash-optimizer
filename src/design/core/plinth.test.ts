import { describe, expect, it } from 'vitest';
import { buildBox, newBox, newOpenCabinet, toCustom, type Box, type CarcassBox } from './box';
import { FACTORY_CABINET, ownPlinth, setbackFor } from './cabinet';
import { compartmentAt, resize } from './compartments';
import { buildCustom } from './custom';
import { addBox, newComposition, placedBoards, resolve, type Composition, type PlacedBox } from './composition';
import { extent } from './frame';
import { legsOf, setLegs } from './legs';
import { NO_PLINTH, plinthBoards, tuckLegs, type PlinthSide } from './plinth';
import { newWardrobe } from './wardrobe';

const box = (params: Partial<{ W: number; H: number; D: number; legs: number }> = {}): Box => {
  const made = newBox('b');
  return { ...made, params: { ...made.params, legs: 100, ...params } };
};
const together = (...boxes: Box[]) =>
  boxes.reduce((c, b, i) => addBox(c, b, `b${i}`), newComposition('c'));
const plinth = (composition: Composition, sides: PlinthSide[]) => {
  const withIt = { ...composition, plinth: { ...NO_PLINTH, sides } };
  return plinthBoards(withIt, resolve(withIt)).map((b) => ({
    x: [b.position.x, b.position.x + b.size.x],
    y: b.size.y,
    z: [b.position.z, b.position.z + b.size.z],
  }));
};

describe('legs', () => {
  it('adds pairs as the box gets wider, below the box', () => {
    expect(legsOf({ W: 600, D: 560, legs: 0, base: 'legs', plinthSetback: 50 })).toEqual([]);
    expect(legsOf({ W: 600, D: 560, legs: 100, base: 'legs', plinthSetback: 50 })).toHaveLength(4);
    expect(legsOf({ W: 1200, D: 560, legs: 100, base: 'legs', plinthSetback: 50 })).toHaveLength(6);
    expect(legsOf({ W: 600, D: 560, legs: 100, base: 'legs', plinthSetback: 50 })[0]!.position.y).toBe(-100);
  });

  it('raises the box in a composition, and what is stacked on it', () => {
    const [low] = resolve(together(box()));
    expect([low!.size.y, low!.position.y]).toEqual([720, 0]);
    expect(Math.min(...low!.boards.filter((b) => b.role !== 'leg').map((b) => b.position.y))).toBe(100);
  });

  it('are part of the height, with the sides ending level with the bottom', () => {
    for (const made of [box(), toCustom(box() as CarcassBox, 'c')]) {
      const boards = buildBox(made).boards!;
      const find = (id: string) => boards.find((b) => b.id === id)!;
      // The bottom is between the sides, not under them.
      expect([find('bottom').position.x, find('bottom').size.x]).toEqual([18, 564]);
      expect([find('side-left').position.y, find('side-left').size.y]).toEqual([0, 620]);
      expect(Math.max(...boards.map((b) => b.position.y + b.size.y))).toBe(620);
    }
  });

  it('can run the sides down to the floor instead', () => {
    const made = box();
    const down = { ...made, params: { ...made.params, base: 'sides' } } as CarcassBox;
    for (const each of [down, toCustom(down, 'c')]) {
      const boards = buildBox(each).boards!;
      const find = (id: string) => boards.find((b) => b.id === id)!;
      // From the floor to the top of the box, 100 below the bottom panel.
      expect([find('side-left').position.y, find('side-left').size.y]).toEqual([-100, 720]);
      expect([find('bottom').position.x, find('bottom').size.x]).toEqual([18, 564]);
      // A plinth board of its own, under the bottom, and no legs.
      const own = find('own-plinth');
      expect([own.position.x, own.size.x, own.position.y, own.size.y]).toEqual([18, 564, -100, 100]);
      expect(legsOf(each.params)).toEqual([]);
    }
  });

  it('sets its own plinth back as far as asked', () => {
    const made = box() as CarcassBox;
    const down = { ...made, params: { ...made.params, base: 'sides' as const, plinthSetback: 30 } };
    const own = buildBox(down).boards!.find((b) => b.id === 'own-plinth')!;
    expect(own.position.z + own.size.z).toBe(530);
  });

  it('fits sides to the floor round a bottom that ran under them', () => {
    const made = box() as CarcassBox;
    const through = toCustom({ ...made, params: { ...made.params, joint: 'topBottomThrough' } }, 'c');
    const down = { ...through, params: { ...through.params, base: 'sides' as const } };
    const boards = buildBox(down).boards!;
    const find = (id: string) => boards.find((b) => b.id === id)!;
    expect([find('side-left').position.y, find('side-left').size.y]).toEqual([-100, 720]);
    expect([find('bottom').position.x, find('bottom').size.x]).toEqual([18, 564]);
  });

  it('keeps the top and bottom between the sides on legs, whatever the joint', () => {
    const made = box() as CarcassBox;
    const through = { ...made, params: { ...made.params, joint: 'topBottomThrough' as const } };
    // Converted before the legs went on: the boards still say top and bottom run through.
    const bare = toCustom({ ...through, params: { ...through.params, legs: 0 } }, 'c');
    for (const each of [through, { ...bare, params: { ...bare.params, legs: 100 } }]) {
      const boards = buildBox(each).boards!;
      const find = (id: string) => boards.find((b) => b.id === id)!;
      for (const id of ['top', 'bottom'])
        expect([find(id).position.x, find(id).size.x]).toEqual([18, 564]);
      expect([find('side-left').position.y, find('side-left').size.y]).toEqual([0, 620]);
    }
  });

  it('leaves editing a legged box to work as before', () => {
    const open = newOpenCabinet('o');
    const raised = setLegs(open.params, open.boards, 100);
    const { boards } = buildCustom(raised.params, raised.boards);
    const field = compartmentAt(raised.params, boards, 300, 300)!;
    expect(field.top.at).toBe(620 - 18);
    const taller = resize(raised.params, raised.boards, field, 'y', field.top.at - field.bottom.at + 50)!;
    expect([taller.params.H, taller.params.legs]).toEqual([770, 100]);
  });

  it('takes the place of the wardrobe plinth', () => {
    const wardrobe = newWardrobe('w', { divider: 'Divider', plinth: 'Plinth' });
    const raised = setLegs(wardrobe.params, wardrobe.boards, 100);
    const built = buildBox({ ...wardrobe, ...raised });
    expect(built.errors).toEqual([]);
    expect(built.boards!.some((b) => b.id === 'plinth')).toBe(false);
    expect(built.boards!.find((b) => b.id === 'bottom')!.position.y).toBe(0);
  });
});

describe('the plinth', () => {
  it('is nothing until sides are chosen, or without legs', () => {
    expect(plinth(together(box()), [])).toEqual([]);
    expect(plinth(together(box({ legs: 0 })), ['front'])).toEqual([]);
  });

  it('spans boxes standing together, set back from the front', () => {
    expect(plinth(together(box(), box({ W: 400 })), ['front'])).toEqual([
      { x: [0, 1000], y: 100, z: [492, 510] },
    ]);
  });

  it('turns the corners onto the chosen ends', () => {
    expect(plinth(together(box()), ['front', 'left'])).toEqual([
      { x: [50, 600], y: 100, z: [492, 510] },
      { x: [50, 68], y: 100, z: [0, 492] },
    ]);
    expect(plinth(together(box()), ['front', 'left', 'right', 'back'])).toHaveLength(4);
  });

  it('breaks where the depth steps', () => {
    expect(plinth(together(box(), box({ D: 400 })), ['front']).map((p) => [p.x, p.z])).toEqual([
      [[0, 600], [492, 510]],
      [[600, 1200], [332, 350]],
    ]);
  });

  it('leaves boxes with sides to the floor to their own plinth', () => {
    const made = box();
    const down = { ...made, params: { ...made.params, base: 'sides' } } as Box;
    expect(plinth(together(down), ['front', 'left'])).toEqual([]);
    // Beside one on legs: no end piece where they meet.
    expect(plinth(together(down, box()), ['front', 'left']).map((p) => p.x)).toEqual([[600, 1200]]);
  });

  it('takes the front offset from each box, and moves the legs with it', () => {
    const made = box() as CarcassBox;
    const deep = { ...made, params: { ...made.params, plinthSetback: 80 } };
    expect(plinth(together(deep), ['front'])[0]!.z).toEqual([462, 480]);
    // Where the offset changes, so does the line of the plinth.
    expect(plinth(together(box(), deep), ['front']).map((p) => p.z)).toEqual([
      [492, 510],
      [462, 480],
    ]);
    const front = (b: Box) => Math.max(...legsOf(b.params).map((l) => l.position.z + l.size.z));
    expect([front(box()), front(deep)]).toEqual([460, 430]);
  });

  it('is cut into pieces that fit a sheet', () => {
    const long = together(box({ W: 1500 }), box({ W: 1500 }));
    expect(plinth(long, ['front']).map((p) => p.x)).toEqual([
      [0, 1500],
      [1500, 3000],
    ]);
  });
});

describe('a plinth round a corner', () => {
  const place = (angle: number, x: number, z: number, W: number, id: string): PlacedBox => ({
    id,
    box: { ...(box({ W }) as Box), id },
    placement: { kind: 'free', position: { x, y: 0, z } },
    links: {},
    ...(angle && { angle }),
  });
  /** The plinth seen from above: [left, right, rear, front] of each piece. */
  const seen = (boxes: PlacedBox[], sides: PlinthSide[] = ['front']) => {
    const c = { ...newComposition('c'), boxes, plinth: { ...NO_PLINTH, sides } };
    return plinthBoards(c, resolve(c)).map((b) => {
      const { x, z } = extent(b);
      return [...x, ...z];
    });
  };
  // A box is 578 deep with its door, 560 without; the plinth faces 510.
  it('makes an L where the run along the wall fills the corner', () => {
    expect(seen([place(0, 0, 0, 1200, 'a'), place(90, 0, 578, 600, 'b')])).toEqual([
      [492, 1200, 492, 510],
      [492, 510, 510, 1178],
    ]);
  });

  it('makes an L where the turned run fills the corner', () => {
    expect(seen([place(0, 578, 0, 1200, 'a'), place(90, 0, 0, 700, 'b')])).toEqual([
      [492, 1778, 492, 510],
      [492, 510, 510, 700],
    ]);
  });

  it('mirrors, in the right hand corner', () => {
    expect(seen([place(0, 0, 0, 1200, 'a'), place(270, 622, 578, 600, 'b')])).toEqual([
      [0, 708, 492, 510],
      [690, 708, 510, 1178],
    ]);
  });

  it('joins a shallow run to a deep one', () => {
    const shallow = place(90, 0, 0, 900, 'b');
    shallow.box = { ...shallow.box, params: { ...shallow.box.params, D: 200 } } as Box;
    expect(seen([place(0, 218, 0, 1200, 'a'), shallow])).toEqual([
      [132, 1418, 492, 510],
      [132, 150, 510, 900],
    ]);
  });

  it('puts no end pieces into the corner', () => {
    const pieces = seen(
      [place(0, 0, 0, 1200, 'a'), place(90, 0, 578, 600, 'b')],
      ['front', 'left', 'right'],
    );
    // Two front pieces, and one end at each far end of the L.
    expect(pieces).toHaveLength(4);
  });

  it('leaves runs far apart alone', () => {
    expect(seen([place(0, 0, 0, 600, 'a'), place(90, 3000, 2000, 600, 'b')])[0]).toEqual([
      0, 600, 492, 510,
    ]);
  });

  // A shallow unit on the left end of a run, facing out to the left: its width
  // is about the run's depth.
  it.each([500, 518, 540, 560])('makes an L round an outer corner, run %i deep', (D) => {
    const run = place(0, 218, 0, 1200, 'a');
    run.box = { ...run.box, params: { ...run.box.params, D } } as Box;
    const unit = place(270, 0, 0, 518, 'b');
    unit.box = { ...unit.box, params: { ...unit.box.params, D: 200 } } as Box;
    const face = Math.min(D, 518) - 50;
    // The unit's door is at 0, its carcass from 18, its plinth 50 further in.
    const expected = [
      [68, 1418, face - 18, face],
      [68, 86, 0, face - 18],
    ];
    for (const sides of [['front', 'left'], ['front']] as PlinthSide[][])
      expect(seen([run, unit], sides), sides.join()).toEqual(expected);
  });

  it('moves legs back behind the plinth', () => {
    const run = place(0, 218, 0, 1200, 'a');
    run.box = { ...run.box, params: { ...run.box.params, D: 500 } } as Box;
    const unit = place(270, 0, 0, 518, 'b');
    unit.box = { ...unit.box, params: { ...unit.box.params, D: 200 } } as Box;
    const c = {
      ...newComposition('c'),
      boxes: [run, unit],
      plinth: { ...NO_PLINTH, sides: ['front', 'left'] as PlinthSide[] },
    };
    const legs = (resolved: ReturnType<typeof resolve>) =>
      placedBoards(resolved).filter((b) => b.role === 'leg');
    const pieces = plinthBoards(c, resolve(c)).map(extent);
    /** Legs standing in a piece, or between it and the outside. */
    const showing = (resolved: ReturnType<typeof resolve>) =>
      legs(resolved)
        .map(extent)
        .filter(({ x, z }) =>
          pieces.some((p) =>
            p.x[1] - p.x[0] > p.z[1] - p.z[0]
              ? x[1] > p.x[0] && x[0] < p.x[1] && z[1] > p.z[0]
              : z[1] > p.z[0] && z[0] < p.z[1] && x[0] < p.x[1] && x[1] < 300,
          ),
        );
    expect(showing(resolve(c)).length).toBeGreaterThan(0);
    const tucked = tuckLegs(c, resolve(c));
    expect(showing(tucked)).toEqual([]);
    expect(legs(tucked)).toHaveLength(legs(resolve(c)).length);
  });

  it('leaves legs alone where there is no plinth', () => {
    const c = { ...newComposition('c'), boxes: [place(0, 0, 0, 600, 'a')] };
    expect(tuckLegs(c, resolve(c))).toEqual(resolve(c));
  });

  it('keeps the rows of legs of a shallow box apart', () => {
    const rows = legsOf({ W: 600, D: 200, legs: 100, base: 'legs', plinthSetback: 50 }).map(
      (l) => l.position.z,
    );
    expect([...new Set(rows)]).toEqual([40, 80]);
  });
});

describe('banding of the plinth', () => {
  const run = (sides: ('front' | 'left' | 'right')[], maxLength = 2750) => {
    const box = newBox('a', { ...FACTORY_CABINET, H: 820, legs: 100 });
    const composition = {
      ...newComposition('c'),
      boxes: [{ id: 'a', box, placement: { kind: 'free' as const, position: { x: 0, y: 0, z: 0 } }, links: {} }],
      plinth: { sides, setback: 50, maxLength },
    };
    return plinthBoards(composition, resolve(composition)).map((b) => b.banded);
  };

  it('covers both ends of a front standing alone, and never the long edges', () => {
    expect(run(['front'])).toEqual([['-x', '+x']]);
  });

  it('leaves bare the end of a side that butts into the front', () => {
    const [front, left] = run(['front', 'left']);
    // The front shows at both corners; the side only at its far end.
    expect(front).toEqual(['-x', '+x']);
    expect(left).toEqual(['-z']);
  });

  it('leaves bare the joints of a long run', () => {
    expect(run(['front'], 400)).toEqual([['-x'], ['+x']]);
  });
});

describe('plinth between sides to the floor', () => {
  it('is flush with the front of the sides unless a setback was chosen', () => {
    expect(setbackFor('sides', 50)).toBe(0);
    expect(setbackFor('sides', 30)).toBe(30);
    expect(setbackFor('legs', 0)).toBe(50);
    expect(setbackFor('legs', 50)).toBe(50);
    expect(ownPlinth({ W: 600, D: 560, T: 18, legs: 100, plinthSetback: 0 }).position.z + 18).toBe(560);
  });
});
