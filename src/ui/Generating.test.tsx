import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FACTORY_SETTINGS } from '../core/settings';
import { LocalStore, STORAGE_KEYS } from '../store/LocalStore';
import { App } from './App';

describe('while the cut lists are being worked out', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('shows that it is working, and then the results', async () => {
    localStorage.setItem(STORAGE_KEYS.locale, 'en');
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ ...FACTORY_SETTINGS, algorithm: 'optimized' }));
    render(<App store={new LocalStore(localStorage)} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Or paste a table' }), {
      target: { value: 'name;material;length;width;quantity\nSide;Oak;700;300;2\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Load pasted text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate cut lists' }));

    const button = screen.getByRole('button', { name: 'Working out the cut lists…' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByTestId('spinner').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('results-panel')).toBeNull();

    await waitFor(() => expect(screen.getByTestId('results-panel')).toBeTruthy());
    expect(screen.queryByTestId('spinner')).toBeNull();
  });
});
