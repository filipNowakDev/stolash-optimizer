import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBox } from '../core/box';
import { addBox, newComposition } from '../core/composition';
import { LocalLibrary } from '../../store/LibraryStore';
import { MemoryStorage } from '../../store/MemoryStorage';
import { CompositionView } from './CompositionView';

vi.mock('../../ui/afterPaint', () => ({ afterPaint: (run: () => void) => run() }));

const two = () =>
  addBox(addBox(newComposition('c1'), newBox('b1'), 'p1'), newBox('b2'), 'p2');

const history = { canUndo: false, canRedo: false, undo: vi.fn(), redo: vi.fn(), record: vi.fn() };

function show(readOnly: boolean) {
  const onChange = vi.fn();
  render(
    <CompositionView
      locale="en"
      library={new LocalLibrary(new MemoryStorage())}
      composition={two()}
      onChange={onChange}
      onEdit={vi.fn()}
      onMakeCutLists={vi.fn()}
      list={null}
      history={history as never}
      readOnly={readOnly}
    />,
  );
  return onChange;
}

/** Drags the second box up and onto the first, as a person would. */
function drag() {
  const box = screen.getByTestId('placed-p2');
  const svg = screen.getByRole('group', { name: 'Composition from the front' });
  // With nothing laid out, pointer pixels are millimetres; up is negative.
  fireEvent(box, new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
  fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: -600, clientY: -718 }));
  fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: -600, clientY: -718 }));
}

describe('CompositionView', () => {
  afterEach(cleanup);

  it('moves a box that is dragged, when it may be edited (the control)', () => {
    const onChange = show(false);
    drag();
    expect(onChange).toHaveBeenCalled();
  });

  it('moves nothing that is dragged, when read only', () => {
    const onChange = show(true);
    drag();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('still lets a box be picked, to see which it is', () => {
    show(true);
    fireEvent(
      screen.getByTestId('placed-p2'),
      new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }),
    );
    expect(screen.getByRole('button', { name: 'Box 2', pressed: true })).toBeTruthy();
  });

  it('moves a box dragged on the plan, when it may be edited (the control)', () => {
    const onChange = show(false);
    fireEvent.click(screen.getByRole('button', { name: 'From above' }));
    const box = screen.getByTestId('plan-p2');
    const svg = screen.getByRole('group', { name: 'The composition seen from above' });
    fireEvent(box, new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: -600, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: -600, clientY: 300 }));
    expect(onChange).toHaveBeenCalled();
  });

  it('keeps the plan view still too', () => {
    const onChange = show(true);
    fireEvent.click(screen.getByRole('button', { name: 'From above' }));
    const box = screen.getByTestId('plan-p2');
    const svg = screen.getByRole('group', { name: 'The composition seen from above' });
    fireEvent(box, new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: -600, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: -600, clientY: 300 }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('changes nothing by any button it still has', () => {
    const onChange = show(true);
    for (const button of screen.getAllByRole('button')) {
      const label = button.textContent ?? '';
      // Opening the drawings or making the cut lists is looking, not changing.
      if (/Drawings|cut lists|Share/i.test(label)) continue;
      fireEvent.click(button);
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
