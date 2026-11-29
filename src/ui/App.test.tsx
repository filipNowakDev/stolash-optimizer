import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
    expect(sheet().querySelectorAll('section')).toHaveLength(6);
    // 4 of part A, 10 across-grain, 3 unbanded and 2 mirror strips; the 4 doors come whole.
    expect(sheet().textContent).toContain('strips: 19, whole elements: 4');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Board drawings' }));
    expect(sheet().querySelectorAll('section')).toHaveLength(5);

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
});

