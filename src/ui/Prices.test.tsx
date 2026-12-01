import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMATEK_TXT } from '../core/fixtures';
import { FACTORY_SETTINGS } from '../core/settings';
import { LocalStore, STORAGE_KEYS } from '../store/LocalStore';
import { App } from './App';

vi.mock('./solver', () => ({ loadSolver: () => Promise.reject(new Error('offline')) }));
vi.mock('./afterPaint', () => ({ afterPaint: (run: () => void) => run() }));

const paste = () => {
  fireEvent.change(screen.getByLabelText('Or paste a table'), { target: { value: FORMATEK_TXT } });
  fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
};
const generate = () =>
  fireEvent.click(screen.getByRole('button', { name: /^(Generate|Update) cut lists$/ }));
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const versionsTable = (name = 'Ways of cutting') => within(screen.getByRole('group', { name }));
const estimate = () => within(screen.getByRole('region', { name: /Price estimate|Szacunek ceny/ }));
const wholesalerVersion = () => screen.getByRole('radio', { name: /all cuts by the wholesaler/ });
/** The figure in a row of the versions table, by its column. */
const figure = (row: HTMLElement, column: string) => {
  const headers = within(row.closest('table')!).getAllByRole('columnheader').map((h) => h.textContent);
  const at = headers.findIndex((h) => h?.includes(column));
  return within(row).getAllByRole('cell')[at]!.textContent!;
};
const rowOf = (radio: HTMLElement) => radio.closest('tr') as HTMLElement;
/** The versions, apart from the other radio buttons on the page. */
const versions = (name?: string) => versionsTable(name).getAllByRole('radio') as HTMLInputElement[];

describe('versions and prices', () => {
  beforeEach(() => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ ...FACTORY_SETTINGS, algorithm: 'optimized' }));
    localStorage.setItem(STORAGE_KEYS.locale, 'en');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
  const open = () => {
    render(<App store={new LocalStore(localStorage)} />);
    paste();
    generate();
  };

  it('lists the version where the wholesaler makes every cut, last, with its price', () => {
    open();
    const radios = versions();
    expect(radios).toHaveLength(5);
    expect(radios[radios.length - 1]).toBe(wholesalerVersion());
    expect(radios[0]!.checked).toBe(true);
    expect(radios[0]).not.toBe(wholesalerVersion());
    expect(versionsTable().getByRole('columnheader', { name: /Price, PLN/ })).toBeTruthy();
    for (const radio of radios) expect(figure(rowOf(radio), 'Price, PLN')).toMatch(/^\d+\.\d\d$/);
  });

  it('shows no cuts of yours for that version, and says why', () => {
    open();
    fireEvent.click(wholesalerVersion());
    expect(figure(rowOf(wholesalerVersion()), 'Your cuts')).toBe('0');
    tab('Cut map');
    expect(
      screen.getAllByText(/the wholesaler cuts every part to size and bands it/).length,
    ).toBeGreaterThan(0);
  });

  it('says where the wholesaler`s meters come from', () => {
    open();
    const cell = within(rowOf(versions()[0]!)).getAllByRole('cell')[2]!;
    expect(cell.getAttribute('title')).toMatch(/strips .* m, short strips .* m, elements cut to size .* m/);
    tab('Cut map');
    expect(screen.getAllByText(/strips .* m · short strips .* m · elements cut to size .* m/).length).toBeGreaterThan(0);
  });

  it('opens every tab of that version without trouble', () => {
    open();
    fireEvent.click(wholesalerVersion());
    for (const name of ['Strip order', 'Finished parts', 'Cut map', 'Strips', 'Order by board', 'For the wholesaler'])
      expect(() => tab(name), name).not.toThrow();
    // No strip to show, and it says so.
    tab('Strips');
    expect(within(screen.getByTestId('results-panel')).getByText('No strips are ordered.')).toBeTruthy();
    tab('Cut map');
    expect(screen.getAllByText(/^How the elements are cut/).length).toBeGreaterThan(0);
  });

  it('leaves the empty strip order and strips of that version off the paper', () => {
    open();
    const printed = () => within(screen.getByTestId('print-sheet'));
    const heading = (name: string) => printed().queryByRole('heading', { name, hidden: true });
    expect(heading('Strip order')).toBeTruthy();
    fireEvent.click(wholesalerVersion());
    expect(heading('Strip order')).toBeNull();
    expect(printed().queryByText('No strips are ordered.')).toBeNull();
  });

  it('says you cut the boards bought whole, even in that version', () => {
    open();
    fireEvent.click(wholesalerVersion());
    const chosen = within(screen.getByRole('group', { name: 'Ordered cut by the wholesaler' }));
    fireEvent.click(chosen.getAllByRole('checkbox')[0]!);
    tab('Cut map');
    expect(screen.getAllByText(/The boards bought whole you cut and band yourself/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Nothing is left to cut in your shop/)).toBeNull();
  });

  it('prices the chosen version like an invoice: boards, cutting, banding, tape, VAT', () => {
    open();
    const price = figure(rowOf(versions()[0]!), 'Price, PLN');
    const e = estimate();
    expect(e.getByText('Cutting')).toBeTruthy();
    expect(e.getByText('Edge banding')).toBeTruthy();
    expect(e.getByText('Edge tape')).toBeTruthy();
    expect(e.getAllByText(/^Board: /).length).toBeGreaterThan(0);
    expect(e.getByText(/VAT 23 %/)).toBeTruthy();
    // The total gross is the price in the table.
    const gross = e.getByRole('row', { name: /^Total/ }).textContent!;
    expect(gross).toContain(price);
  });

  it('follows the version that is chosen', () => {
    open();
    const first = figure(rowOf(versions()[0]!), 'Price, PLN');
    const last = figure(rowOf(wholesalerVersion()), 'Price, PLN');
    expect(estimate().getByRole('row', { name: /^Total/ }).textContent).toContain(first);
    fireEvent.click(wholesalerVersion());
    expect(estimate().getByRole('row', { name: /^Total/ }).textContent).toContain(last);
  });

  it('takes a new price at once, without generating again, and remembers it', () => {
    open();
    const before = figure(rowOf(versions()[0]!), 'Price, PLN');
    tab('Prices');
    const cutting = screen.getByRole('textbox', { name: /Cutting, per meter/ });
    expect((cutting as HTMLInputElement).value).toBe('6.03');
    fireEvent.change(cutting, { target: { value: '12' } });
    expect(figure(rowOf(versions()[0]!), 'Price, PLN')).not.toBe(before);
    expect(estimate().getByText('12.00')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.settings)!).priceCutting).toBe(12);
  });

  it('offers the invoice`s prices as the defaults', () => {
    render(<App store={new LocalStore(localStorage)} />);
    tab('Prices');
    const value = (name: RegExp) => (screen.getByRole('textbox', { name }) as HTMLInputElement).value;
    expect(value(/Board, per sheet/)).toBe('230');
    expect(value(/Cutting, per meter/)).toBe('6.03');
    expect(value(/Edge banding \(the work\)/)).toBe('6.52');
    expect(value(/Edge tape \(the material\)/)).toBe('2.51');
    expect(value(/Tape bought over/)).toBe('19.5');
    expect(value(/VAT/)).toBe('23');
    expect((screen.getByRole('checkbox', { name: /rounded up to a whole meter/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('refuses a price that is not a number, and keeps the last good one', () => {
    render(<App store={new LocalStore(localStorage)} />);
    tab('Prices');
    const field = screen.getByRole('textbox', { name: /Cutting, per meter/ });
    fireEvent.change(field, { target: { value: 'abc' } });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.settings)!).priceCutting).toBe(6.03);
    fireEvent.change(field, { target: { value: '0' } });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.settings)!).priceCutting).toBe(0);
  });

  it('gives a material a board price of its own', () => {
    open();
    const before = estimate().getAllByText(/^Board: /).length;
    tab('Materials');
    const inputs = screen.getAllByRole('textbox', { name: /^Price per board, PLN: / });
    expect(inputs.length).toBeGreaterThan(0);
    expect((inputs[0] as HTMLInputElement).placeholder).toBe('230.00');
    fireEvent.change(inputs[0]!, { target: { value: '310' } });
    fireEvent.blur(inputs[0]!);
    expect(estimate().getAllByText('310.00').length).toBeGreaterThan(0);
    expect(estimate().getAllByText(/^Board: /)).toHaveLength(before);
    // Emptied, it goes back to the usual price.
    fireEvent.change(inputs[0]!, { target: { value: '' } });
    fireEvent.blur(inputs[0]!);
    expect(estimate().queryByText('310.00')).toBeNull();
  });

  it('charges a board type bought whole for its boards only', () => {
    open();
    expect(estimate().getByText('Cutting')).toBeTruthy();
    const chosen = within(screen.getByRole('group', { name: 'Ordered cut by the wholesaler' }));
    for (const box of chosen.getAllByRole('checkbox')) fireEvent.click(box);
    expect(estimate().queryByText('Cutting')).toBeNull();
    expect(estimate().queryByText('Edge banding')).toBeNull();
    expect(estimate().queryByText('Edge tape')).toBeNull();
    expect(estimate().getAllByText(/^Board: /).length).toBeGreaterThan(0);
    // The table prices it the same way.
    const checked = versions().find((radio) => radio.checked)!;
    expect(estimate().getByRole('row', { name: /^Total/ }).textContent).toContain(
      figure(rowOf(checked), 'Price, PLN'),
    );
  });

  it('is in Polish with a comma, for a Polish user', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Polski' }));
    expect(screen.getByRole('columnheader', { name: /Cena, zł/ })).toBeTruthy();
    expect(estimate().getByText('Cięcie')).toBeTruthy();
    expect(estimate().getByText(/VAT 23 %/)).toBeTruthy();
    const first = figure(rowOf(versions('Warianty cięcia')[0]!), 'Cena, zł');
    expect(first).toMatch(/^\d+,\d\d$/);
  });
});
