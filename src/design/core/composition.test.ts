import { describe, expect, it } from 'vitest';
import { newBox, newOpenCabinet, type Box } from './box';
import {
  addBox,
  addParameter,
  attach,
  boxOverlaps,
  changeParameter,
  detach,
  drop,
  editBox,
  link,
  newComposition,
  placedBoards,
  removeBox,
  removeParameter,
  resolve,
  setDimension,
  type Composition,
} from './composition';
import { addDrawers } from './drawers';
import { compartmentAt } from './compartments';
import { buildCustom } from './custom';

const carcass = (width: number): Box => ({ ...newBox('lib'), params: { ...newBox('lib').params, W: width } });

/** Two boxes side by side: 600 wide then 400 wide. */
const pair = () => addBox(addBox(newComposition('c'), carcass(600), 'a', 'lib'), carcass(400), 'b');
const at = (c: Composition, id: string) => resolve(c).find((r) => r.placed.id === id)!;
const xy = (c: Composition, id: string) => [at(c, id).position.x, at(c, id).position.y];

describe('a composition', () => {
  it('copies a box in, beside what is there and following it', () => {
    const library = carcass(600);
    const c = addBox(newComposition('c'), library, 'a', 'lib');
    library.params.W = 999;
    expect(at(c, 'a').size.x).toBe(600);
    expect(c.boxes[0]!.box.id).toBe('a');
    const two = pair();
    expect(xy(two, 'b')).toEqual([600, 0]);
    expect(two.boxes[1]!.placement.kind).toBe('attached');
  });

  it('keeps attached boxes attached when a size changes', () => {
    const c = setDimension(pair(), 'a', 'W', 800);
    expect(xy(c, 'b')).toEqual([800, 0]);
  });

  it('stacks and attaches on the other sides too', () => {
    const top = attach(pair(), 'b', 'a', '+y');
    expect(xy(top, 'b')).toEqual([0, 720]);
    const left = attach(pair(), 'b', 'a', '-x', { x: 10, y: 0, z: 0 });
    expect(xy(left, 'b')).toEqual([-410, 0]);
  });

  it('refuses to go in a circle', () => {
    const c = pair();
    expect(attach(c, 'a', 'b', '+x')).toBe(c);
    expect(attach(c, 'a', 'a', '+x')).toBe(c);
  });

  it('leaves followers where they are when their box goes', () => {
    const c = removeBox(pair(), 'a');
    expect(c.boxes).toHaveLength(1);
    expect(c.boxes[0]!.placement).toEqual({ kind: 'free', position: { x: 600, y: 0, z: 0 } });
    expect(xy(detach(pair(), 'b'), 'b')).toEqual([600, 0]);
  });

  it('snaps a dragged box to a face and attaches it', () => {
    const onTop = drop(pair(), 'b', 8, 712, 20);
    expect(onTop.boxes[1]!.placement).toMatchObject({ kind: 'attached', to: 'a', side: '+y' });
    expect(xy(onTop, 'b')).toEqual([0, 720]);
    // Slid along the face, it keeps the shift.
    expect(xy(drop(pair(), 'b', 150, 712, 20), 'b')).toEqual([150, 720]);
    const away = drop(pair(), 'b', 1500, 10, 20);
    expect(away.boxes[1]!.placement).toEqual({ kind: 'free', position: { x: 1500, y: 0, z: 0 } });
  });

  it('drags followers along', () => {
    const c = drop(pair(), 'a', 1000, 0, 20);
    expect([xy(c, 'a'), xy(c, 'b')]).toEqual([
      [1000, 0],
      [1600, 0],
    ]);
  });

  it('marks boxes taking the same space', () => {
    expect(boxOverlaps(resolve(pair()))).toEqual([]);
    const c = detach(pair(), 'b', { x: 300, y: 0, z: 0 });
    expect(boxOverlaps(resolve(c))).toEqual([['a', 'b']]);
  });

  it('puts every board where its box stands', () => {
    const boards = placedBoards(resolve(pair()));
    expect(boards.find((b) => b.id === 'b:side-left')!.position.x).toBe(600);
    expect(new Set(boards.map((b) => b.id)).size).toBe(boards.length);
  });

  it('keeps the drawers of different boxes apart', () => {
    const open = newOpenCabinet('o');
    const field = compartmentAt(open.params, buildCustom(open.params, open.boards).boards, 300, 300)!;
    let n = 0;
    const filled = { ...open, boards: addDrawers(open.params, open.boards, field, 1, () => `d${++n}`) };
    const c = addBox(addBox(newComposition('c'), filled, 'a'), filled, 'b');
    const drawers = new Set(placedBoards(resolve(c)).flatMap((b) => (b.drawer ? [b.drawer] : [])));
    expect(drawers.size).toBe(2);
  });

  it('edits a placed box without touching its place', () => {
    const c = editBox(pair(), 'b', carcass(700));
    expect([at(c, 'b').size.x, at(c, 'b').placed.box.id]).toEqual([700, 'b']);
    expect(xy(c, 'b')).toEqual([600, 0]);
  });
});

describe('shared parameters', () => {
  const linked = () => {
    let c = addParameter(pair(), 'p', 'Depth', 450);
    c = link(c, 'a', 'D', { parameter: 'p', offset: 0 });
    return link(c, 'b', 'D', { parameter: 'p', offset: -20 });
  };

  it('changes every linked box at once, offsets and all', () => {
    const c = changeParameter(linked(), 'p', { value: 500 });
    expect(resolve(c).map((r) => r.box.params.D)).toEqual([500, 480]);
  });

  it('keeps the value when unlinked or when the parameter goes', () => {
    expect(at(link(linked(), 'a', 'D', null), 'a').box.params.D).toBe(450);
    const gone = removeParameter(linked(), 'p');
    expect(resolve(gone).map((r) => r.box.params.D)).toEqual([450, 430]);
    expect(gone.boxes.every((b) => Object.keys(b.links).length === 0)).toBe(true);
  });

  it('gives way to a value typed for one box', () => {
    const c = changeParameter(setDimension(linked(), 'a', 'D', 300), 'p', { value: 500 });
    expect(resolve(c).map((r) => r.box.params.D)).toEqual([300, 480]);
  });

  it('lets go of a link when the size is changed in the designer', () => {
    const c = linked();
    const shown = at(c, 'a').box;
    const edited = editBox(c, 'a', { ...shown, params: { ...shown.params, D: 300 } } as Box);
    expect(Object.keys(edited.boxes[0]!.links)).toEqual([]);
    // An edit that leaves the size alone keeps the link.
    expect(Object.keys(editBox(c, 'a', { ...shown, name: 'x' }).boxes[0]!.links)).toEqual(['D']);
  });

  it('marks a box the parameter makes impossible', () => {
    const c = changeParameter(linked(), 'p', { value: 0 });
    expect(resolve(c).map((r) => r.valid)).toEqual([false, false]);
  });
});
