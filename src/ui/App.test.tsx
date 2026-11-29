import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { newBox } from '../design/core/box';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMATEK_TXT } from '../core/fixtures';
import { FACTORY_SETTINGS } from '../core/settings';
import { LocalStore, STORAGE_KEYS } from '../store/LocalStore';
import { App } from './App';

// Loading the real solver is covered in the core tests; here it is unreachable.
vi.mock('./solver', () => ({ loadSolver: () => Promise.reject(new Error('offline')) }));

/** The open result tab, apart from the element list and the print sheet. */
const panel = () => within(screen.getByTestId('results-panel'));

const paste = () => {
  fireEvent.change(screen.getByLabelText('Or paste a table'), {
    target: { value: FORMATEK_TXT },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
};
const generate = () =>
  fireEvent.click(screen.getByRole('button', { name: /^(Generate|Update) cut lists$/ }));

vi.mock('./afterPaint', () => ({ afterPaint: (run: () => void) => run() }));

describe('App', () => {
  // These tests are about the screens, so they use the algorithm that needs no download.
  beforeEach(() => {
    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ ...FACTORY_SETTINGS, algorithm: 'optimized' }),
    );
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('switches language from the header menu and remembers it', () => {
    const store = new LocalStore(localStorage);
    render(<App store={store} />);

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Polski' }));

    expect(screen.getByRole('tab', { name: 'Płyta i piła' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('pl');
    expect(store.loadLocale()).toBe('pl');
  });

  it('starts empty on every visit, keeping the language', () => {
    const store = new LocalStore(localStorage);
    const { unmount } = render(<App store={store} />);
    paste();
    generate();
    expect(panel().getAllByRole('cell', { name: '600' })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Polski' }));
    expect(panel().getAllByRole('cell', { name: '600' })).toHaveLength(2);
    expect(panel().getByRole('columnheader', { name: 'Okleina L1' })).toBeTruthy();
    expect(panel().getAllByRole('cell', { name: 'Obrzeże 0,8 mm' })).toHaveLength(3);

    unmount();
    render(<App store={store} />);
    expect(screen.getAllByText('Brak elementów')).toHaveLength(3);
    expect(screen.queryByTestId('results-panel')).toBeNull();
  });

  it('empties the page when the session is cleared', () => {
    render(<App store={new LocalStore(localStorage)} />);
    paste();
    generate();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear session' }));
    expect(screen.getAllByText('No elements yet')).toHaveLength(3);
    expect(screen.queryByTestId('results-panel')).toBeNull();
  });

  it('switches the shown result with the chosen version', () => {
    const store = new LocalStore(localStorage);
    render(<App store={store} />);
    paste();
    generate();

    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios[0]!.checked).toBe(true);
    fireEvent.click(radios[1]!);
    expect((screen.getAllByRole('radio')[1] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Waste, m²' }));
    expect(screen.getAllByRole('radio')).toHaveLength(radios.length);
  });

  it('shows results only after Generate and says when they are out of date', () => {
    const store = new LocalStore(localStorage);
    render(<App store={store} />);
    const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
    expect(button('Generate cut lists').disabled).toBe(true);

    paste();
    expect(screen.queryByTestId('results-panel')).toBeNull();
    generate();
    expect(button('Up to date').disabled).toBe(true);

    // A changed setting leaves the old results alone until asked.
    const length = screen.getByLabelText(/Board length/) as HTMLInputElement;
    fireEvent.change(length, { target: { value: '2800' } });
    expect(button('Update cut lists').disabled).toBe(false);
    expect(panel().queryByRole('cell', { name: '2800' })).toBeNull();
    // Putting it back needs no update.
    fireEvent.change(length, { target: { value: '2760' } });
    expect(button('Up to date').disabled).toBe(true);

    fireEvent.change(length, { target: { value: '2800' } });
    generate();
    expect(panel().getAllByRole('cell', { name: '2800' }).length).toBeGreaterThan(0);
  });

  it('offers a choice of packing algorithm that applies on the next generation', () => {
    render(<App store={new LocalStore(localStorage)} />);
    paste();
    generate();
    const select = screen.getByLabelText(/Packing algorithm/) as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['highs', 'optimized', 'ffd']);

    fireEvent.change(select, { target: { value: 'ffd' } });
    generate();
    expect(panel().getAllByRole('cell', { name: '600' })).toHaveLength(2);
  });

  it('uses HiGHS by default and still gives results when it cannot load', async () => {
    localStorage.clear();
    render(<App store={new LocalStore(localStorage)} />);
    expect((screen.getByLabelText(/Packing algorithm/) as HTMLSelectElement).value).toBe('highs');
    paste();
    generate();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(panel().getAllByRole('cell', { name: '600' })).toHaveLength(2);
  });

  it('leaves unticked elements out and prints the ticked sections', () => {
    const store = new LocalStore(localStorage);
    render(<App store={store} />);
    paste();

    // Row 6 is part A.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include 6 Przykład A' }));
    generate();
    expect(screen.getByText('Elements: 11 of 12 selected')).toBeTruthy();
    expect(panel().getAllByRole('cell', { name: '600' })).toHaveLength(1);

    // Ticking it again brings it back without a new import.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include 6 Przykład A' }));
    generate();
    expect(panel().getAllByRole('cell', { name: '600' })).toHaveLength(2);

    const sheet = () => document.querySelector('[data-testid="print-sheet"]')!;
    expect(sheet().querySelectorAll(':scope > section')).toHaveLength(6);
    expect(sheet().textContent).toContain('Strips without banding');
    // 4 of part A, 10 across-grain, 3 unbanded and 2 mirror strips; the 4 doors come whole.
    expect(sheet().textContent).toContain('strips: 19, whole elements: 4');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Board drawings' }));
    expect(sheet().querySelectorAll(':scope > section')).toHaveLength(5);

    expect(sheet().classList.contains('mono')).toBe(false);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Black and white' }));
    expect(sheet().classList.contains('mono')).toBe(true);
  });
});

describe('Design view', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('turns a designed cabinet into the part list', () => {
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Width' }), { target: { value: '800' } });
    expect(screen.getByRole('cell', { name: '796' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Make cut lists' }));
    expect(screen.getByRole('tab', { name: 'Elements (6/6)' })).toBeTruthy();
  });

  it('blocks the cut lists while a value is invalid', () => {
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    fireEvent.change(screen.getByRole('textbox', { name: /^Width/ }), { target: { value: '0' } });
    expect(screen.getByText('Enter a number above 0.')).toBeTruthy();
    const make = screen.getByRole('button', { name: 'Make cut lists' });
    expect((make as HTMLButtonElement).disabled).toBe(true);
  });

  const type = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
  const value = (name: string) =>
    (screen.getByRole('textbox', { name }) as HTMLInputElement).value;
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const setCount = (what: 'shelves' | 'drawers', count: number) => {
    type(`Number of ${what}`, String(count));
    click(`Set ${what}`);
  };
  const open = () => {
    const view = render(<App store={new LocalStore(localStorage)} />);
    click('Design');
    return view;
  };

  it('saves boxes to a library that survives a reload', async () => {
    const first = open();
    expect(screen.getByText('Type a box name to save it.')).toBeTruthy();
    type('Box name', 'Base');
    type('Width', '800');
    click('Save');
    await screen.findByText('Saved.');

    type('Box name', 'Narrow');
    type('Width', '400');
    click('Save as new');
    await screen.findByRole('button', { name: 'Delete: Narrow' });
    first.unmount();

    open();
    expect(value('Box name')).toBe('Narrow');
    fireEvent.click(await screen.findByRole('button', { name: /^Base/ }));
    expect(value('Width')).toBe('800');
    expect(screen.getByRole('button', { name: 'Base – Door' })).toBeTruthy();
  });

  it('asks before dropping unsaved changes or deleting', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    open();
    type('Box name', 'Base');
    click('Save');
    await screen.findByText('Saved.');

    type('Width', '700');
    click('New box');
    expect(value('Width')).toBe('700');
    click('Delete: Base');
    expect(screen.getByRole('button', { name: 'Delete: Base' })).toBeTruthy();

    confirm.mockReturnValue(true);
    click('Delete: Base');
    await screen.findByText('No saved boxes yet.');
    click('New box');
    expect(value('Box name')).toBe('');
    expect(value('Width')).toBe('600');
    confirm.mockRestore();
  });

  it('builds a custom box board by board and keeps it in the library', async () => {
    const first = open();
    click('New custom box');
    const make = () => screen.getByRole('button', { name: 'Make cut lists' }) as HTMLButtonElement;
    expect(make().disabled).toBe(true);

    click('+ Side');
    const side = JSON.parse(localStorage.getItem('stolash.box.v1')!).boards[0].id;
    click('+ Shelf');
    fireEvent.change(screen.getByRole('combobox', { name: 'Width, from' }), {
      target: { value: `max:${side}` },
    });
    expect(screen.getByRole('cell', { name: '582' })).toBeTruthy();
    type('Box name', 'Niche');
    click('Save');
    await screen.findByText('Saved.');
    first.unmount();

    open();
    expect(screen.getByRole('button', { name: 'Niche – Shelf' })).toBeTruthy();
    expect(make().disabled).toBe(false);
  });

  it('converts a carcass without touching the saved one', async () => {
    open();
    type('Box name', 'Base');
    click('Save');
    await screen.findByText('Saved.');

    click('Convert to custom');
    expect(screen.getByText('Not saved to the library.')).toBeTruthy();
    click('Side 1');
    click('Remove board');
    expect(screen.queryByRole('button', { name: 'Side 1' })).toBeNull();
    click('Save');
    await screen.findByText('Saved.');
    expect(screen.getAllByRole('button', { name: 'Delete: Base' })).toHaveLength(2);
  });

  it('shapes a board by removing and dragging points', () => {
    open();
    click('New custom box');
    click('+ Side');
    click('Shape the board');
    click('Remove point 3');
    expect(screen.getByRole('button', { name: 'Side (shaped A)' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Side (shaped A)' })).toBeTruthy();

    // Seen from the side the board is face on; its second point is pulled down 100 mm.
    click('From the side');
    const saved = () => JSON.parse(localStorage.getItem('stolash.box.v1')!).boards[0];
    const point = screen.getByTestId('point-2');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    expect(saved().outline[1].u).toEqual({ side: 'max', offset: 0 });
    fireEvent(point, new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 100 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    expect(saved().outline[1].u).toEqual({ side: 'max', offset: 100 });
  });

  it('drags a board in the front view', () => {
    open();
    click('New custom box');
    click('+ Shelf');
    const saved = () => JSON.parse(localStorage.getItem('stolash.box.v1')!).boards[0];
    const board = screen.getByTestId(`sketch-${saved().id}`);
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(board, new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: -100 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    expect(saved().axes.y.at).toEqual({ to: null, at: 0.5, offset: 100 });
  });

  it('turns and tilts a board', () => {
    open();
    click('New custom box');
    click('+ Shelf');
    const saved = () => JSON.parse(localStorage.getItem('stolash.box.v1')!).boards[0];
    click('90° in front view');
    expect(saved().thicknessAxis).toBe('x');
    fireEvent.change(screen.getByRole('combobox', { name: 'Tilt as seen' }), {
      target: { value: 'front' },
    });
    type('Angle, ° clockwise', '30');
    expect(saved().tilt).toEqual({ view: 'front', angle: 30 });
  });

  it('starts a wardrobe', () => {
    const confirm = vi.spyOn(window, 'confirm');
    open();
    click('New wardrobe');
    expect(value('Width')).toBe('1200');
    // In the board list and in the parts table.
    expect(screen.getAllByRole('button', { name: 'Divider' })).toHaveLength(2);
    // Left untouched, it is dropped without asking.
    click('New box');
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('divides and fills compartments on the drawing board, with undo', () => {
    open();
    click('New cabinet to divide');
    const saved = () => JSON.parse(localStorage.getItem('stolash.box.v1')!).boards as { role: string }[];
    const count = (role: string) => saved().filter((b) => b.role === role).length;
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    // With nothing laid out, pointer coordinates are millimetres from the top left.
    const pointer = (type: string, x: number, y: number) =>
      fireEvent(svg, new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));

    // A line drawn downwards makes an upright.
    pointer('pointerdown', 300, 200);
    pointer('pointermove', 300, 400);
    pointer('pointerup', 300, 400);
    expect(count('side')).toBe(3);

    // A click opens the compartment on the left.
    pointer('pointerdown', 100, 300);
    pointer('pointerup', 100, 300);
    setCount('shelves', 2);
    expect(count('shelf')).toBe(2);

    pointer('pointerdown', 450, 300);
    pointer('pointerup', 450, 300);
    click('Door');
    expect(count('door')).toBe(1);

    click('Undo');
    expect(count('door')).toBe(0);
    click('Redo');
    expect(count('door')).toBe(1);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(count('door')).toBe(0);

    // The first of the two is in the board list.
    fireEvent.click(screen.getAllByRole('button', { name: 'Divider' })[0]!);
    click('Delete');
    expect(count('side')).toBe(2);
  });

  it('fills a compartment with drawers', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    setCount('drawers', 3);
    expect(screen.getAllByRole('button', { name: 'Drawer side' })).not.toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'Drawer front' })).not.toHaveLength(0);
  });

  it('renames and reorders elements in the list', () => {
    open();
    click('New custom box');
    click('+ Side');
    click('+ Shelf');
    const names = () =>
      (JSON.parse(localStorage.getItem('stolash.box.v1')!).boards as { role: string; name?: string }[]).map(
        (b) => b.name ?? b.role,
      );

    click('Rename Shelf');
    const field = screen.getByRole('textbox', { name: 'New name' });
    fireEvent.change(field, { target: { value: 'Plank' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(names()).toEqual(['side', 'Plank']);

    // Escape leaves the name alone.
    fireEvent.doubleClick(screen.getAllByRole('button', { name: 'Plank' })[0]!);
    const again = screen.getByRole('textbox', { name: 'New name' });
    fireEvent.change(again, { target: { value: 'Other' } });
    fireEvent.keyDown(again, { key: 'Escape' });
    expect(names()).toEqual(['side', 'Plank']);

    click('Move Plank up');
    expect(names()).toEqual(['Plank', 'side']);
    const rows = screen.getByRole('list', { name: 'Boards' }).querySelectorAll(':scope > li');
    fireEvent.dragStart(rows[0]!);
    fireEvent.drop(rows[1]!);
    expect(names()).toEqual(['side', 'Plank']);

    click('Delete element Plank');
    expect(names()).toEqual(['side']);
  });

  it('keeps a drawer together in the list', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    setCount('drawers', 2);
    expect(screen.getByRole('button', { name: 'Drawer 2' })).toBeTruthy();
    click('Delete element Drawer 1');
    expect(screen.queryByRole('button', { name: 'Drawer 2' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('stolash.box.v1')!).boards).toHaveLength(5 + 6);
  });

  it('puts two doors over several picked compartments, hung on opposite sides', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    const pick = (y: number, shiftKey = false) => {
      fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: y, shiftKey }));
      fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    };
    pick(300);
    click('Top and bottom');
    pick(600);
    click('Top and bottom');
    pick(600);
    pick(400, true);
    expect(screen.getByText('Picked: 2')).toBeTruthy();
    expect(screen.getAllByTestId('picked')).toHaveLength(2);
    // With several picked, only doors are on offer.
    expect(screen.queryByRole('textbox', { name: 'Number of shelves' })).toBeNull();
    click('Two doors');
    const boards = JSON.parse(localStorage.getItem('stolash.box.v1')!).boards as {
      role: string;
      hinge?: string;
    }[];
    expect(boards.filter((b) => b.role === 'door').map((b) => b.hinge)).toEqual(['left', 'right']);
    // The opening lines of the two point at each other, meeting in the middle.
    const [first, second] = screen
      .getAllByTestId('opening')
      .map((line) => line.getAttribute('points')!.split(' ').map((p) => Number(p.split(',')[0])));
    expect(first![1]).toBeGreaterThan(first![0]!);
    expect(second![1]).toBeLessThan(second![0]!);
    expect(second![1]! - first![1]!).toBeCloseTo(3, 0);
  });

  it('takes a typed number of shelves, and nought to remove them', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    const pick = () => {
      fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
      fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    };
    const shelves = () =>
      (JSON.parse(localStorage.getItem('stolash.box.v1')!).boards as { role: string }[]).filter(
        (b) => b.role === 'shelf',
      ).length;

    pick();
    setCount('shelves', 6);
    expect(shelves()).toBe(6);
    // Picking one of the gaps still means all the shelves of the section.
    pick();
    expect(value('Number of shelves')).toBe('6');
    type('Number of shelves', '99');
    expect(screen.getByText('Does not fit')).toBeTruthy();
    setCount('shelves', 0);
    expect(shelves()).toBe(0);
  });

  it('makes drawers internal or external as chosen, and removes them with nought', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    const pick = () => {
      fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
      fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    };
    const select = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    const count = (role: string) =>
      (JSON.parse(localStorage.getItem('stolash.box.v1')!).boards as { role: string }[]).filter(
        (b) => b.role === role,
      ).length;

    pick();
    select('Drawer type', 'merivobox-M');
    select('Drawer placement', 'inner');
    setCount('drawers', 2);
    expect([count('drawerBottom'), count('drawerFront')]).toEqual([2, 0]);

    pick();
    expect(value('Number of drawers')).toBe('2');
    select('Drawer placement', 'outer');
    setCount('drawers', 2);
    expect([count('drawerBottom'), count('drawerFront')]).toEqual([2, 2]);

    pick();
    setCount('drawers', 0);
    expect([count('drawerBottom'), count('drawerFront')]).toEqual([0, 0]);
  });

  it('deletes a compartment, joining it or shrinking the box', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    const pick = (x: number) => {
      fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: 300 }));
      fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    };
    const dividers = () =>
      (JSON.parse(localStorage.getItem('stolash.box.v1')!).boards as { name?: string }[]).filter(
        (b) => b.name === 'Divider',
      ).length;

    pick(300);
    click('Side by side');
    pick(100);
    click('Join with the right');
    expect([dividers(), value('Width')]).toEqual([0, '600']);
    pick(300);
    click('Side by side');
    pick(100);
    click('Cut out, box narrower');
    expect([dividers(), value('Width')]).toEqual([0, '309']);
  });

  it('puts a door beside a fixed front, on corner hinges', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    type('Fixed front width, mm', '250');
    click('Add');
    expect(screen.getByRole('cell', { name: '250' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '343' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: /95° blind corner hinge \(79B9550\)/ })).toBeTruthy();
  });

  it('gives drawers their own heights', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    type('Number of drawers', '3');
    click('Set drawers');
    // Picked again, now with drawers in it.
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    type('Drawer 1: height, mm', '140');
    type('Drawer 2: height, mm', '200');
    // The lowest takes the rest: 716 less the two gaps and the two typed.
    expect(screen.getByRole('textbox', { name: 'Drawer 3: height, mm' })).toHaveProperty(
      'placeholder',
      '370',
    );
    click('Apply sizes');
    const room = screen.getByRole('list', { name: 'Room inside the drawers' });
    expect(room.children).toHaveLength(3);
    expect(room.textContent).toMatch(/Drawer 1: height \d/);
    for (const width of ['140', '200', '370'])
      expect(screen.getAllByRole('cell', { name: width }).length).toBeGreaterThan(0);
  });

  it('chooses what the body and fronts are made of', () => {
    open();
    click('New cabinet to divide');
    const pick = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    pick('Body: decor', 'white');
    pick('Fronts: decor', 'sonoma');
    pick('Fronts: board', 'blockboard');
    pick('Fronts: Milled pattern', 'frame');
    expect(screen.getByRole('combobox', { name: 'Fronts: Milled pattern' })).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: 'Laminated chipboard White' }).length).toBeGreaterThan(0);
  });

  it('opens a workspace file from the menu', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    open();
    type('Box name', 'Carried over');
    const text = JSON.stringify({
      kind: 'stolash-backup',
      version: 1,
      boxes: [],
      compositions: [],
      workspace: { box: { ...newBox('x'), name: 'From the file' }, session: null },
    });
    click('Menu');
    fireEvent.change(screen.getByLabelText('Workspace file to open'), {
      target: { files: [new File([text], 'w.json')] },
    });
    await screen.findByText('Opened. Boxes: 0, compositions: 0.');
    expect(screen.getByRole('textbox', { name: 'Box name' })).toHaveProperty(
      'value',
      'From the file',
    );
  });

  it('shows printable drawings with numbered elements and holes', async () => {
    open();
    click('Drawings for printing');
    const sheets = await screen.findByRole('dialog', { name: 'Printable drawings' });
    expect(sheets.querySelectorAll('.sheet').length).toBeGreaterThan(5);
    expect(screen.getByRole('region', { name: 'Assembly: carcass' })).toBeTruthy();
    const quantity = (name: string) =>
      within(sheets).queryByRole('cell', { name })?.closest('tr')!.lastElementChild!.textContent;
    expect([quantity('confirmat screw'), quantity('dowel')]).toEqual(['12', undefined]);
    fireEvent.change(screen.getByRole('combobox', { name: 'Carcass joints' }), {
      target: { value: 'confirmatDowel' },
    });
    expect([quantity('confirmat screw'), quantity('dowel')]).toEqual(['8', '12']);
    click('Close (Esc)');
    expect(screen.queryByRole('dialog', { name: 'Printable drawings' })).toBeNull();
  });

  it('shows what a door is made of and overrides it on the element', () => {
    open();
    click('New wardrobe');
    const pick = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    pick('Fronts: decor', 'cashmere');
    click('Door 1');
    expect(screen.getByRole('option', { name: 'Fronts: Laminated chipboard Cashmere' })).toBeTruthy();
    // The override is offered on the element alone, not among the box's settings.
    expect(screen.queryByText('Single fronts')).toBeNull();
    pick('Door 1: decor', 'graphite');
    expect(
      screen.getAllByRole('cell', { name: 'Laminated chipboard Graphite' }).length,
    ).toBeGreaterThan(0);
  });

  it('picks a ready-made handle colour and orders it by name', () => {
    open();
    click('New wardrobe');
    const pick = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    pick('Door handles: handle', 'bar');
    pick('Door handles: colour preset', 'brass');
    const colour = screen.getByLabelText('Door handles: handle colour') as HTMLInputElement;
    expect(colour.value).toBe('#b59a57');
    expect(screen.getByText(/160 mm hole spacing, Brass|160 mm.*Brass/)).toBeTruthy();
  });

  it('takes blockboard to be 19 mm unless a thickness was set by hand', () => {
    open();
    click('New wardrobe');
    const pick = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    const thickness = () =>
      (screen.getByLabelText('Front thickness, mm') as HTMLInputElement).value;
    pick('Fronts: decor', 'oak');
    pick('Fronts: board', 'blockboardVeneer');
    expect(thickness()).toBe('19');
    pick('Fronts: board', 'mdf');
    expect(thickness()).toBe('18');
    fireEvent.change(screen.getByLabelText('Front thickness, mm'), { target: { value: '22' } });
    pick('Fronts: board', 'blockboard');
    expect(thickness()).toBe('22');
  });

  it('starts new boxes with the default settings chosen in the menu', () => {
    open();
    click('Menu');
    click('Default settings…');
    const dialog = within(screen.getByRole('dialog', { name: 'Default settings' }));
    fireEvent.change(dialog.getByLabelText('Body thickness, mm'), { target: { value: '25' } });
    fireEvent.click(dialog.getByLabelText('New boxes have a plinth'));
    fireEvent.click(dialog.getByRole('button', { name: 'Close' }));
    click('New wardrobe');
    expect(screen.getByRole('checkbox', { name: 'Plinth' })).toHaveProperty('checked', true);
    expect(screen.getAllByRole('cell', { name: '25' }).length).toBeGreaterThan(0);
  });

  it('adds a side panel to the parts and says on the sheets whose they are', async () => {
    open();
    click('New wardrobe');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Panel on the left' }));
    expect(screen.getAllByText('Side panel').length).toBeGreaterThan(0);
    click('Drawings for printing');
    const sheets = await screen.findByRole('dialog', { name: 'Printable drawings' });
    fireEvent.change(within(sheets).getByLabelText('Project'), { target: { value: 'Bedroom' } });
    expect(sheets.textContent).toMatch(/Project: Bedroom · Box: box /i);
    expect(sheets.textContent).toContain('In the box: Side panel');
    expect(sheets.textContent).toMatch(/sheet 1 of \d+/);
  });

  it('zooms the schematic and resizes it', () => {
    open();
    click('New wardrobe');
    const sketch = screen.getByRole('group', { name: 'Drawing board' });
    const whole = sketch.getAttribute('viewBox')!;
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(Number(sketch.getAttribute('viewBox')!.split(' ')[2])).toBeCloseTo(
      Number(whole.split(' ')[2]) / 1.25,
    );
    click('Fit');
    expect(sketch.getAttribute('viewBox')).toBe(whole);
    const view = screen.getByTestId('view-schematic');
    fireEvent.keyDown(within(view.parentElement!).getByRole('separator'), { key: 'ArrowDown' });
    expect(view.style.height).toBe('440px');
    localStorage.removeItem('stolash.view.schematic');
  });

  it('undoes and redoes changes to a composition', () => {
    open();
    click('Composition');
    const undo = () => screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement;
    const boxes = () => screen.queryByRole('list', { name: 'Boxes' });
    expect(undo().disabled).toBe(true);
    click('Add a box');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'New box' }));
    expect(boxes()).toBeTruthy();
    fireEvent.click(undo());
    expect(boxes()).toBeNull();
    click('Redo');
    expect(boxes()).toBeTruthy();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(boxes()).toBeNull();
  });

  it('changes the gaps between fronts', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    click('Two doors');
    expect(screen.getByRole('cell', { name: '296.5' })).toBeTruthy();
    type('Between fronts', '5');
    expect(screen.getByRole('cell', { name: '295.5' })).toBeTruthy();
    type('Round the fronts', '4');
    expect(screen.getByRole('cell', { name: '293.5' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '712' })).toBeTruthy();
  });

  it('fills the window with the 3D view and leaves it with Escape', () => {
    open();
    const viewer = () => screen.getByRole('region', { name: '3D view' });
    click('Full screen');
    expect(viewer().className).toContain('fixed inset-0');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(viewer().className).not.toContain('fixed');
  });

  it('chooses how the back of a custom box is fitted', () => {
    open();
    click('New cabinet to divide');
    const choose = (value: string) =>
      fireEvent.change(screen.getByRole('combobox', { name: 'Back type' }), { target: { value } });
    choose('rebate');
    expect(value('Rebate width')).toBe('8');
    expect(screen.getByText(/rebate 8 mm wide and 3 mm deep/)).toBeTruthy();
    choose('groove');
    type('Distance from rear edge', '20');
    expect(screen.getByText(/slot 8 mm deep, 20 mm from the rear edge/)).toBeTruthy();
    choose('overlay');
    expect(screen.queryByText(/Machining/)).toBeNull();
  });

  it('splits a compartment by button and sets its exact size', () => {
    open();
    click('New cabinet to divide');
    const svg = screen.getByRole('group', { name: 'Drawing board' });
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    click('Side by side');
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 300 }));
    fireEvent(svg, new MouseEvent('pointerup', { bubbles: true }));
    const menu = () => screen.getByRole('group', { name: 'Compartment' });
    const input = (name: string) =>
      Array.from(menu().querySelectorAll('label'))
        .find((l) => l.textContent === name)!
        .querySelector('input')!;
    expect(input('Width').value).toBe('273');
    fireEvent.change(input('Width'), { target: { value: '200' } });
    click('Set width');
    // The menu stays on the compartment, showing its new size.
    expect(input('Width').value).toBe('200');
    expect(screen.getByText(/Width changes the board on the right/)).toBeTruthy();
    fireEvent.change(input('Width'), { target: { value: '900' } });
    expect(screen.getByText('Does not fit')).toBeTruthy();
  });
});

describe('changing the material of listed elements', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
  it('swaps every element of one material for another', () => {
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: { value: 'name;material;length;width;quantity\nSide;Oak;700;300;1\nShelf;Board;500;280;1\nTop;Board;500;280;1\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Materials' }));
    const swap = screen.getByRole('combobox', { name: 'Swap for: Board' });
    fireEvent.change(swap, { target: { value: '0' } });
    expect(screen.queryByRole('combobox', { name: /Swap for/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /Elements/ }));
    for (const name of ['Material 1 Side', 'Material 2 Shelf', 'Material 3 Top'])
      expect((screen.getByRole('combobox', { name }) as HTMLSelectElement).value).toBe('Oak');
  });

  it('prints a legend for the wholesaler under every board', () => {
    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ ...FACTORY_SETTINGS, algorithm: 'optimized' }),
    );
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: { value: 'name;material;length;width;quantity\nSide;Oak;700;300;2\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate cut lists' }));
    const sheet = screen.getByTestId('print-sheet');
    const legends = sheet.querySelectorAll('ul[aria-label="Legend"]');
    expect(legends.length).toBe(sheet.querySelectorAll('figure ul').length);
    expect(legends.length).toBeGreaterThan(0);
    expect(legends[0]!.textContent).toContain('Cut by the wholesaler');
  });

  it('orders by board type, and leaves out boards bought whole', () => {
    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ ...FACTORY_SETTINGS, algorithm: 'optimized' }),
    );
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: {
        value: 'name;material;length;width;quantity;thickness\nSide;White;700;300;2;18\nBack;Hdf;600;500;1;3\n',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate cut lists' }));
    const sheet = () => within(screen.getByTestId('print-sheet'));
    const white = () => sheet().getAllByRole('region', { name: 'White · 18 mm (boards: 1)', hidden: true });
    expect(sheet().getAllByText(/strip 300 mm wide/).length).toBe(1);
    // Once over its cut maps and once in the report.
    expect(white()).toHaveLength(2);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Hdf · 3 mm (boards: 1)' }));
    expect(screen.getByTestId('print-sheet').textContent).toContain(
      'whole boards 2760 × 2030 mm, we cut them ourselves: 1 pcs',
    );
    expect(screen.getByTestId('print-sheet').textContent).not.toContain('strip 500 mm wide');
    // In the order itself, the board bought whole stands as one board of its size.
    fireEvent.click(screen.getByRole('tab', { name: 'Strip order' }));
    const row = within(screen.getByTestId('results-panel')).getByRole('cell', { name: 'Hdf' }).closest('tr')!;
    expect([...row.cells].map((cell) => cell.textContent).slice(0, 4)).toEqual(['1', '2760', '2030', '3']);
    expect(row.textContent).toContain('whole board, uncut');
  });

  it('says what was added to the cut lists and what was removed, with a way back', () => {
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: { value: 'name;material;length;width;quantity\nSide;Oak;700;300;2\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    const notice = () => screen.getByTestId('notice');
    expect(notice().textContent).toContain('Added to the cut lists: Pasted text (rows: 1)');

    fireEvent.click(screen.getByRole('button', { name: /^Remove/ }));
    expect(notice().textContent).toContain('Removed from the cut lists: Pasted text');
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();

    fireEvent.click(within(notice()).getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: /^Remove/ })).toBeTruthy();
    expect(notice().textContent).toBe('');
  });

  it('shows and prints for the wholesaler only what they cut and band', () => {
    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ ...FACTORY_SETTINGS, algorithm: 'optimized' }),
    );
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: {
        value:
          'name;material;length;width;quantity;left;right;top;bottom\nShelf;Oak;700;300;2;PCV;;;\nDoor;Oak;600;400;1;PCV;PCV;PCV;PCV\n',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate cut lists' }));
    const sheet = () => screen.getByTestId('print-sheet');
    expect(sheet().textContent).toContain('Shelf');

    fireEvent.click(screen.getByRole('tab', { name: 'For the wholesaler' }));
    const view = within(screen.getByTestId('results-panel')).getByTestId('wholesaler');
    expect(within(view).getByRole('region', { name: 'Strips and boards to order' })).toBeTruthy();
    expect(within(view).getByRole('region', { name: 'Elements to cut to size and band' })).toBeTruthy();
    // The door comes cut; the shelves are only a strip, with none of them drawn.
    expect(view.textContent).toContain('Door');
    expect(view.textContent).not.toContain('Shelf');
    expect(view.querySelector('.own-cut')).toBeNull();

    // The view sets the print mode, which swaps every page.
    expect((screen.getByRole('radio', { name: 'Print for the wholesaler' }) as HTMLInputElement).checked).toBe(true);
    expect(sheet().textContent).toContain('Order for the wholesaler');
    expect(sheet().textContent).not.toContain('Shelf');
    fireEvent.click(screen.getByRole('radio', { name: 'Print for me' }));
    expect(sheet().textContent).toContain('Shelf');
  });

  it('changes one element, or all of a material', () => {
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: {
        value:
          'name;material;length;width;quantity\nSide;Oak;700;300;2\nShelf;Oak;500;280;1\n',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    const value = (name: string) =>
      (screen.getByRole('combobox', { name }) as HTMLInputElement).value;
    const commit = (field: HTMLElement, text: string) => {
      fireEvent.change(field, { target: { value: text } });
      fireEvent.keyDown(field, { key: 'Enter' });
    };

    fireEvent.change(screen.getByRole('combobox', { name: 'Material 2 Shelf' }), {
      target: { value: ' other' },
    });
    commit(screen.getByRole('textbox', { name: 'Material 2 Shelf' }), 'Birch');
    expect([value('Material 1 Side'), value('Material 2 Shelf')]).toEqual(['Oak', 'Birch']);

    fireEvent.click(screen.getByRole('tab', { name: 'Materials' }));
    commit(screen.getByRole('textbox', { name: 'Material: Oak' }), 'Walnut');
    fireEvent.click(screen.getByRole('tab', { name: /^Elements/ }));
    expect([value('Material 1 Side'), value('Material 2 Shelf')]).toEqual(['Walnut', 'Birch']);
  });
});

describe('several sources in one job', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
  const paste = (text: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: { value: text },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
  };
  const rows = () => screen.getByRole('tabpanel').querySelectorAll('tbody tr').length;

  it('exports the included elements, for PRO100 unless asked otherwise', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:x';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    const clicked = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
    render(<App store={new LocalStore(localStorage)} />);
    paste('name;material;length;width;quantity\nSide;Oak;700;300;2\nShelf;Oak;500;280;1\n');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include 2 Shelf' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export parts list' }));
    expect(names).toEqual(['lista-formatek.csv']);
    // One row, in the PRO100 layout.
    expect(blobs[0]!.size).toBe('"Side";"700";"   ";"300";"   ";"";"2";"Oak"\r\n'.length);
    fireEvent.change(screen.getByRole('combobox', { name: 'Export format' }), {
      target: { value: 'tektonis' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Export parts list' }));
    expect(names[1]).toBe('formatki.csv');
    clicked.mockRestore();
  });

  it('adds files and designs, names each element\'s source and removes one', async () => {
    render(<App store={new LocalStore(localStorage)} />);
    const file = (name: string, text: string) =>
      new File([text], name, { type: 'text/csv' });
    const input = document.querySelector('input[type=file]')!;
    fireEvent.change(input, {
      target: {
        files: [
          file('a.csv', 'name;material;length;width;quantity\nSide;Oak;700;300;2\n'),
          file('b.csv', 'name;material;length;width;quantity\nShelf;Oak;500;280;1\nTop;Oak;500;300;1\n'),
        ],
      },
    });
    expect(await screen.findByText('Rows loaded: 3')).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'a.csv' })).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: 'b.csv' })).toHaveLength(2);

    // Leaving one out survives another source arriving.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include 2 Shelf' }));
    paste('name;material;length;width;quantity\nBack;Hdf;600;500;1\n');
    expect(screen.getByText('Rows loaded: 4')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Elements (3/4)' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Design' }));
    fireEvent.click(screen.getByRole('button', { name: 'Make cut lists' }));
    expect(screen.getAllByRole('cell', { name: 'Design: box' }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Remove b.csv' }));
    expect(screen.queryByRole('cell', { name: 'b.csv' })).toBeNull();
    expect(screen.getByRole('cell', { name: 'a.csv' })).toBeTruthy();
    expect(rows()).toBeGreaterThan(2);
    fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));
    expect(screen.queryByText(/Rows loaded/)).toBeNull();
  });
});

