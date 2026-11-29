import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBox } from '../design/core/box';
import { newComposition } from '../design/core/composition';
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import { App } from './App';

vi.mock('./afterPaint', () => ({ afterPaint: (run: () => void) => run() }));

describe('Composition', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const type = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
  const select = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
  const shelf = () => JSON.parse(localStorage.getItem('stolash.compositions.v1')!);
  const saved = () => shelf().list.find((c: { id: string }) => c.id === shelf().current);
  const open = () => {
    localStorage.setItem('stolash.locale.v1', 'en');
    const view = render(<App store={new LocalStore(localStorage)} />);
    click('Composition');
    return view;
  };
  const add = (start: string) => {
    click('Add a box');
    click(start);
  };

  it('places boxes side by side, copies from the library and survives a reload', async () => {
    const first = open();
    click('Design');
    type('Box name', 'Base');
    click('Save');
    await screen.findByText('Saved.');
    click('Composition');

    click('Add a box');
    fireEvent.click(await screen.findByRole('button', { name: /^Base/ }));
    add('New box');
    expect(saved().boxes).toHaveLength(2);
    expect(saved().boxes[1].placement).toMatchObject({ kind: 'attached', side: '+x' });
    expect(screen.getByRole('cell', { name: 'Base – Door' })).toBeTruthy();
    first.unmount();

    open();
    expect(screen.getByRole('button', { name: 'Base' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Box 2' })).toBeTruthy();
  });

  it('prints the whole composition, drawing alike boxes once', async () => {
    open();
    add('New box');
    add('New box');
    click('Drawings for printing');
    const set = await screen.findByRole('dialog', { name: 'Printable drawings' }, { timeout: 5000 });
    for (const name of ['Composition from the front', 'Composition from above', 'Boxes of the composition'])
      expect(within(set).getByRole('region', { name })).toBeTruthy();
    // Two boxes of one design: one set of sheets, saying where both stand.
    expect(within(set).getAllByRole('region', { name: 'Assembly: carcass' })).toHaveLength(1);
    expect(set.textContent).toContain('in the composition: 1, 2, copies: 2');
    const total = set.querySelectorAll('.sheet').length;
    expect(set.textContent).toContain(`sheet 1 of ${total}`);
    expect(set.textContent).toContain(`sheet ${total} of ${total}`);
  });

  it('prints several compositions at once and lists hinges in a table', async () => {
    open();
    add('New box');
    const hardware = () => screen.getByRole('table', { name: 'Hardware to buy' });
    expect(within(hardware()).getByRole('cell', { name: /CLIP top BLUMOTION hinge/ })).toBeTruthy();
    expect(within(hardware()).getByRole('cell', { name: 'confirmat screw' })).toBeTruthy();

    click('Copy composition');
    for (const box of screen.getAllByRole('checkbox', { name: /^Tick/ })) fireEvent.click(box);
    click('Drawings for the ticked');
    const set = await screen.findByRole('dialog', { name: 'Printable drawings' }, { timeout: 5000 });
    expect(within(set).getAllByRole('region', { name: 'Composition from the front' })).toHaveLength(2);
    const total = set.querySelectorAll('.sheet').length;
    expect(set.textContent).toContain(`sheet ${total} of ${total}`);
    // One list of everything to buy opens the set, summed over both.
    const first = set.querySelector('.sheet') as HTMLElement;
    expect(first.getAttribute('aria-label')).toBe('To buy, all together');
    const row = within(first).getByRole('cell', { name: 'confirmat screw' }).closest('tr')!;
    const own = within(set).getAllByRole('region', { name: 'Boxes of the composition' });
    const each = own.map((section) =>
      Number(within(section).getByRole('cell', { name: 'confirmat screw' }).closest('tr')!.lastElementChild!.textContent),
    );
    expect(Number(row.lastElementChild!.textContent)).toBe(each[0]! + each[1]!);
    // Each keeps its own name, so there is no field to rename them all by.
    expect(within(set).queryByLabelText('Project')).toBeNull();
  });

  it('gives the plinth a material of its own', () => {
    open();
    add('New box');
    const settings = () => within(screen.getByRole('region', { name: 'Plinth' }));
    fireEvent.click(settings().getByRole('checkbox', { name: 'Front' }));
    fireEvent.change(settings().getByRole('combobox', { name: 'Plinth: decor' }), {
      target: { value: 'graphite' },
    });
    expect(settings().getByRole('combobox', { name: 'Plinth: board' })).toBeTruthy();
  });

  it('puts a plinth over the legs of the boxes standing together', () => {
    open();
    click('Design');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Plinth' }));
    expect(screen.getByRole('cell', { name: 'adjustable leg, 100 mm' }).closest('tr')!.textContent).toContain('4');
    click('Composition');
    add('New box');
    add('New box');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Front' }));
    // A new box has no legs yet.
    expect(screen.queryByRole('cell', { name: 'Plinth' })).toBeNull();
    expect(screen.getByText(/No box stands on legs yet/)).toBeTruthy();
  });

  it('turns a box a quarter turn or by any angle', () => {
    open();
    add('New box');
    click('Turn by +90°');
    expect(saved().boxes[0].angle).toBe(90);
    type('Turned, degrees', '37');
    expect(saved().boxes[0].angle).toBe(37);
    click('Duplicate');
    expect(saved().boxes[1].angle).toBe(37);
  });

  it('moves a box about the floor in the view from above', () => {
    open();
    add('New box');
    add('New box');
    click('From above');
    const second = saved().boxes[1].id;
    const box = screen.getByTestId(`plan-${second}`);
    const plan = screen.getByRole('group', { name: 'The composition seen from above' });
    const at = (clientX: number, clientY: number) => ({ bubbles: true, clientX, clientY });
    // Away from its neighbour and out from the wall.
    fireEvent(box, new MouseEvent('pointerdown', at(0, 0)));
    fireEvent(plan, new MouseEvent('pointermove', at(500, 900)));
    fireEvent(plan, new MouseEvent('pointerup', at(500, 900)));
    expect(saved().boxes[1].placement).toEqual({ kind: 'free', position: { x: 1100, y: 0, z: 900 } });
  });

  it('lets a number be typed into the selected box one character at a time', () => {
    open();
    add('New box');
    for (const [name, typed] of [
      ['Width', '900'],
      ['Turned, degrees', '45'],
      ['X, mm', '120'],
    ] as const) {
      const input = screen.getByRole('textbox', { name });
      input.focus();
      for (let i = 1; i <= typed.length; i++)
        fireEvent.change(input, { target: { value: typed.slice(0, i) } });
      // Still the same field, with the focus where it was.
      expect(screen.getByRole('textbox', { name })).toBe(input);
      expect(document.activeElement).toBe(input);
    }
    const [box] = saved().boxes;
    expect([box.box.params.W, box.angle, box.placement.position.x]).toEqual([900, 45, 120]);
  });

  it('keeps several compositions and sends the ticked ones to the cut lists', () => {
    open();
    type('Composition name', 'Kitchen');
    add('New box');
    click('New composition');
    type('Composition name', 'Bedroom');
    add('New box');
    expect(shelf().list.map((c: { name: string }) => c.name)).toEqual(['Kitchen', 'Bedroom']);
    click('Kitchen');
    expect(screen.getByRole('textbox', { name: 'Composition name' })).toHaveProperty(
      'value',
      'Kitchen',
    );
    for (const name of ['Kitchen', 'Bedroom'])
      fireEvent.click(screen.getByRole('checkbox', { name: `Tick: ${name}` }));
    click('Cut lists for the ticked');
    expect(screen.getAllByText('Composition: Kitchen').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Composition: Bedroom').length).toBeGreaterThan(0);
  });

  it('copies and deletes a composition, always keeping one', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    open();
    type('Composition name', 'Kitchen');
    click('Copy composition');
    expect(saved().name).toBe('Kitchen (copy)');
    click('Delete composition');
    click('Delete composition');
    expect(shelf().list).toHaveLength(1);
    expect(saved().name).toBe('');
  });

  it('takes over the single composition of an earlier version', () => {
    localStorage.setItem(
      'stolash.composition.v1',
      JSON.stringify({ schemaVersion: 1, id: 'old', name: 'Before', parameters: [], boxes: [] }),
    );
    open();
    expect(screen.getByRole('button', { name: 'Before' })).toBeTruthy();
  });

  it('restores a backup without losing what is there', async () => {
    const library = new LocalLibrary(localStorage);
    const composition = (id: string) => ({ ...newComposition(id), name: id });
    await library.saveCompositions({ current: 'a', list: [composition('a')] });
    await library.save({ ...newBox('x'), name: 'Saved' });
    const file = await library.backup();
    localStorage.clear();
    await library.saveCompositions({ current: 'b', list: [composition('b')] });
    expect(await library.restoreBackup(file)).toEqual({ boxes: 1, compositions: 1 });
    expect(library.loadCompositions().list.map((c) => c.id)).toEqual(['b', 'a']);
    expect(await library.list()).toHaveLength(1);
    await expect(library.restoreBackup('{"kind":"other"}')).rejects.toThrow();
    expect(library.loadCompositions().list).toHaveLength(2);
  });

  it('ticks several boxes of the library for the cut lists', async () => {
    open();
    click('Design');
    type('Box name', 'Base');
    click('Save');
    await screen.findByText('Saved.');
    type('Box name', 'Tall');
    click('Save as new');
    await screen.findByRole('checkbox', { name: 'Tick: Tall' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tick all' }));
    click('Cut lists for the ticked');
    expect(screen.getAllByText('Design: Base').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Design: Tall').length).toBeGreaterThan(0);
  });

  it('changes many boxes through one parameter', () => {
    open();
    add('New box');
    add('New box');
    click('Add a parameter');
    const parameter = saved().parameters[0].id;
    click('Box 1');
    select('Depth from', parameter);
    click('Box 2');
    select('Depth from', parameter);
    type('Depth: offset, mm', '-20');
    type('Value 1, mm', '500');
    expect(screen.getByRole('textbox', { name: 'Depth' })).toHaveProperty('value', '480');
    click('Box 1');
    expect(screen.getByRole('textbox', { name: 'Depth' })).toHaveProperty('value', '500');
  });

  it('snaps a dragged box on top of another', () => {
    open();
    add('New box');
    add('New box');
    const [, second] = saved().boxes;
    const box = screen.getByTestId(`placed-${second.id}`);
    const svg = screen.getByRole('group', { name: 'Composition from the front' });
    // With nothing laid out, pointer pixels are millimetres; up is negative.
    fireEvent(box, new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: -600, clientY: -718 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true, clientX: -600, clientY: -718 }));
    expect(saved().boxes[1].placement).toMatchObject({ kind: 'attached', side: '+y' });
  });

  it('edits a placed box in the designer, and makes cut lists of all', () => {
    open();
    add('New box');
    add('New box');
    click('Box 2');
    click('Edit design');
    expect(screen.getByText(/editing a box of the composition/)).toBeTruthy();
    type('Width', '400');
    click('Back to the composition');
    expect(saved().boxes.map((b: { box: { params: { W: number } } }) => b.box.params.W)).toEqual([
      600, 400,
    ]);
    click('Make cut lists');
    expect(screen.getAllByRole('cell', { name: /^Box 1 – / }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('cell', { name: /^Box 2 – / }).length).toBeGreaterThan(0);
  });

  it('removes a box and leaves the other where it was', () => {
    open();
    add('New box');
    add('New box');
    click('Box 1');
    click('Remove box');
    expect(saved().boxes).toHaveLength(1);
    expect(saved().boxes[0].placement).toEqual({ kind: 'free', position: { x: 600, y: 0, z: 0 } });
  });
});
