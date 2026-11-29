import { describe, expect, it } from 'vitest';
import { newOpenCabinet } from './box';
import { addShelves, compartmentAt, setRemovable, split } from './compartments';
import { buildCustom } from './custom';
import { newWardrobe } from './wardrobe';

const open = newOpenCabinet('o');
const built = (boards: typeof open.boards) => buildCustom(open.params, boards).boards;
const field = compartmentAt(open.params, built(open.boards), 300, 300)!;
/** Where a board's front edge and rear edge are. */
const depth = (boards: typeof open.boards, id: string) => {
  const board = built(boards).find((b) => b.id === id)!;
  return [board.position.z, board.position.z + board.size.z];
};

describe('how deep a shelf is', () => {
  it('runs from the back to the front edges when it divides', () => {
    const boards = split(open.params, open.boards, field, 'y', 360, 5, 'divide');
    // The back is 3 thick, the sides 560 deep.
    expect(depth(boards, 'divide')).toEqual([3, 560]);
  });

  it('stands back from the front only while it is removable', () => {
    const boards = addShelves(open.params, open.boards, field, 1, () => 'loose');
    expect(depth(boards, 'loose')).toEqual([3, 540]);
    const fixed = boards.map((b) => (b.id === 'loose' ? setRemovable(b, false, open.params) : b));
    expect(depth(fixed, 'loose')).toEqual([3, 560]);
    const again = fixed.map((b) => (b.id === 'loose' ? setRemovable(b, true, open.params) : b));
    expect(depth(again, 'loose')).toEqual([3, 540]);
  });

  it('is so in a new wardrobe', () => {
    const wardrobe = newWardrobe('w', { divider: 'D', plinth: 'P' });
    const boards = buildCustom(wardrobe.params, wardrobe.boards).boards;
    const front = (id: string) => {
      const board = boards.find((b) => b.id === id)!;
      return board.position.z + board.size.z;
    };
    expect(front('shelf-hat')).toBe(front('side-left'));
    expect(front('shelf-1')).toBe(front('side-left') - 20);
  });
});
